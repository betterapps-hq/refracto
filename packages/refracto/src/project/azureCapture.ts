import { z } from "zod"
import { azureArtifact } from "../adapters/azure/artifact.ts"
import type { readAzureBuild } from "../adapters/azure/build.ts"
import { azurePullRequests } from "../adapters/azure/pullRequests.ts"
import { imagesIn } from "../adapters/objectStorage.ts"
import { publishPreview } from "../adapters/previewRetention.ts"
import { ASSETS, manifestKey } from "../adapters/storybookKeys.ts"
import { collect } from "../collect.ts"
import type { DeletableObjects } from "../contracts/objectStore.ts"
import type { StoryResult, RunRecord, VisualResult } from "../contracts/runRecord.ts"
import { imagePresence } from "../engine/blobs.ts"
import { compareText } from "../engine/capturePlan.ts"
import { contentTypeOf } from "../engine/contentTypes.ts"
import { measurePngs } from "../engine/imageComparison.ts"
import { measurePictures, pictureMeasurements } from "../engine/measurePictures.ts"
import { findRemovedStories } from "../engine/removedStories.ts"
import { hashBytes } from "../hash.ts"
import { mapAhead } from "../mapAhead.ts"
import { readPngSize } from "../pngSize.ts"
import { publishedRun } from "./partSchema.ts"
import { manifest as storybookManifest } from "./receiveStorybook.ts"
import { storedBaselines } from "./storedBaselines.ts"

type Build = Awaited<ReturnType<typeof readAzureBuild>>

/** Ignore the artifact's origin, summary, baseline, review state and comparison. Only the dashboard makes those decisions. */
export async function azureCapture(
  objects: DeletableObjects,
  build: Build,
  id: string,
  project: string,
  artifact: string,
  checkLease?: () => void
): Promise<RunRecord> {
  const files = await azureArtifact(build, build.buildId, artifact)
  const raw: unknown = JSON.parse(await files.report())
  const report = publishedRun.parse(raw)
  const { storybook } = z.object({ storybook: storybookManifest.optional() }).parse(raw)
  const { environment, results } = report

  if (!results.length || new Set(results.map((item) => item.key)).size !== results.length) {
    throw new Error("Expected one result per screenshot.")
  }

  const scope = { project, branch: build.branch, commit: build.commit, environment }
  const manifest = await storedBaselines(objects).loadBaselines(scope)
  const images = imagesIn(objects)
  const has = imagePresence(images)
  const dimensions = new Map<string, NonNullable<ReturnType<typeof readPngSize>>>()
  const pullRequest = await azurePullRequests(build).find(scope)

  if (!pullRequest) {
    throw new Error("The Azure pull request has changed.")
  }

  const required = new Set<string>()

  const captured = results.map((item) => {
    const { outcome } = item

    if (
      item.unchangedSince !== undefined ||
      outcome.status !== "captured" ||
      outcome.visual.unstable ||
      outcome.accessibility.status === "failed" ||
      outcome.test?.failure
    ) {
      throw new Error("An Azure capture failed or was unstable.")
    }

    required.add(outcome.visual.image)

    return { ...item, outcome }
  })

  const missing: string[] = []

  for await (const hash of mapAhead(required, async (hash) => ((await has(hash)) ? null : hash))) {
    if (hash) {
      missing.push(hash)
    }
  }

  // Keep only a few writes in flight, including when the entire baseline is new.
  async function save({ hash, bytes }: { hash: string; bytes: Buffer }) {
    const size = readPngSize(bytes)

    if (
      !size ||
      !size.width ||
      !size.height ||
      size.width * size.height > 16000000 ||
      !bytes.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex")) ||
      hashBytes(bytes) !== hash
    ) {
      throw new Error("Invalid Azure capture image.")
    }

    await images.write(hash, bytes)
    dimensions.set(hash, size)
  }

  await collect(mapAhead(files.images(missing), save, 3))

  async function compare(item: (typeof captured)[number]): Promise<StoryResult> {
    const { key, outcome } = item

    const image = outcome.visual.image
    const baseline = manifest?.entries[key] ?? null
    const previous = baseline?.image
    let visual: VisualResult = { status: "unchanged", image, unstable: false }

    if (!previous) {
      visual = { status: "new", image, previous: null, unstable: false }
    } else if (previous !== image) {
      const before = await images.read(previous)
      const after = await images.read(image)

      if (!before || !after) {
        throw new Error("A screenshot needed for comparison is missing.")
      }

      const comparison = measurePngs(before, after)

      if (comparison.status === "different") {
        visual = { status: "changed", image, baseline: previous, comparison, unstable: false }
      }
    }

    return {
      key,
      storyId: item.storyId,
      mode: item.mode,
      name: item.name,
      title: item.title,
      file: item.file,
      hasTest: item.hasTest,
      durationMs: item.durationMs,
      ...(item.viewport && { viewport: item.viewport }),
      baseline,
      acceptedViolations: baseline?.violations ?? {},
      decisions: { image: null, violations: null },
      outcome: {
        status: "captured",
        visual,
        accessibility: outcome.accessibility,
        content: outcome.content,
        ...(outcome.test && { test: outcome.test })
      }
    }
  }

  const captures = await collect(mapAhead(captured, compare, 3))
  captures.push(...findRemovedStories(manifest, captures))
  captures.sort((a, b) => compareText(a.key, b.key))
  const measure = pictureMeasurements(images)
  const sizes = await measurePictures(captures, async (hash) => dimensions.get(hash) ?? measure(hash))

  if (sizes.missingPictures.length) {
    throw new Error("The Azure review has missing images.")
  }

  if (storybook) {
    const names = Object.keys(storybook)

    if (
      !storybook["index.html"] ||
      !storybook["iframe.html"] ||
      !storybook["index.json"] ||
      names.length > 10000 ||
      names.some((name) =>
        name
          .split("/")
          .some(
            (segment) =>
              !segment ||
              segment === "." ||
              segment === ".." ||
              encodeURIComponent(decodeURIComponent(segment)) !== segment
          )
      )
    ) {
      throw new Error("Invalid Storybook manifest.")
    }

    // Fetch only files referenced by this build. Verify every byte before publishing its manifest.
    const types = new Map(Object.entries(storybook).map(([name, hash]) => [hash, contentTypeOf(name)]))
    const existing = new Set((await objects.list(ASSETS, Number.MAX_SAFE_INTEGER)).map((item) => item.key))
    const missingAssets = [...types.keys()].filter((hash) => !existing.has(ASSETS + hash))
    let size = 0

    const saveAsset = async ({ hash, bytes }: { hash: string; bytes: Buffer }) => {
      size += bytes.length

      if (hashBytes(bytes) !== hash || size > 256 * 1024 * 1024) {
        throw new Error("Invalid or oversized Storybook preview.")
      }

      await objects.write(ASSETS + hash, bytes, {
        contentType: types.get(hash)!,
        createOnly: true,
        isImmutable: true
      })
    }

    // Leave connections for the ZIP stream and lease renewal. Never publish a partial preview.
    await collect(mapAhead(files.assets(missingAssets), saveAsset, 4))

    await objects.write(manifestKey(id), Buffer.from(JSON.stringify(storybook)), {
      contentType: "application/json",
      createOnly: true
    })
    checkLease?.()
    await publishPreview(objects, build.number, id)
  }

  return {
    formatVersion: 1,
    id,
    ...scope,
    pullRequest,
    startedAt: build.queued,
    title: build.title,
    author: null,
    review: null,
    results: captures,
    modes: report.modes,
    captureMs: report.captureMs,
    workers: report.workers,
    externalHosts: report.externalHosts,
    unreachableHosts: report.unreachableHosts,
    ...sizes
  }
}

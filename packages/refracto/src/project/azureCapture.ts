import { azureArtifact } from "../adapters/azure/artifact.ts"
import type { readAzureBuild } from "../adapters/azure/build.ts"
import { azurePullRequests } from "../adapters/azure/pullRequests.ts"
import { imagesIn } from "../adapters/objectStorage.ts"
import { collect } from "../collect.ts"
import type { ObjectStore } from "../contracts/objectStore.ts"
import type { StoryResult, RunRecord, VisualResult } from "../contracts/runRecord.ts"
import { imagePresence } from "../engine/blobs.ts"
import { compareText } from "../engine/capturePlan.ts"
import { measurePngs } from "../engine/imageComparison.ts"
import { measurePictures, pictureMeasurements } from "../engine/measurePictures.ts"
import { findRemovedStories } from "../engine/removedStories.ts"
import { hashBytes } from "../hash.ts"
import { mapAhead } from "../mapAhead.ts"
import { readPngSize } from "../pngSize.ts"
import { publishedRun } from "./partSchema.ts"
import { storedBaselines } from "./storedBaselines.ts"

type Build = Awaited<ReturnType<typeof readAzureBuild>>

/** Ignore the artifact's origin, summary, baseline, review state and comparison. Only the dashboard makes those decisions. */
export async function azureCapture(
  objects: ObjectStore,
  build: Build,
  id: string,
  project: string,
  artifact: string
): Promise<RunRecord> {
  const files = await azureArtifact(build, build.buildId, artifact)
  const report = publishedRun.parse(JSON.parse(await files.report()))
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

  for (const hash of required) {
    if (!(await has(hash))) {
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

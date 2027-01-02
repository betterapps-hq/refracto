import { expect, it, vi } from "vite-plus/test"
import type { RunRecord } from "../contracts/runRecord.ts"
import { memoryObjects } from "../fixtures/memoryObjects.ts"
import { createResult, createRun } from "../fixtures/results.ts"
import { startHost } from "../fixtures/startHost.ts"
import { baselineImages, storedBaselines } from "../project/storedBaselines.ts"
import { RetentionPolicy } from "../retentionPolicy.ts"
import { githubHistory } from "./github/history.ts"
import { imagesIn, runsIn } from "./objectStorage.ts"
import { pruneHistory } from "./retention.ts"

const current = "a".repeat(64)
const gone = "b".repeat(64)
const baseline = "c".repeat(64)

const changed = createResult({
  baseline: { image: baseline, violations: {} },
  outcome: {
    status: "captured",
    content: null,
    accessibility: { status: "off" },
    visual: {
      status: "changed",
      image: gone,
      baseline,
      unstable: false,
      comparison: {
        status: "different",
        differentPixels: 1,
        totalPixels: 2,
        areas: [],
        sizeChanged: false
      }
    }
  },
  decisions: { image: "accepted", violations: null }
})

const same = createResult({
  storyId: "other",
  key: "other/default",
  baseline: { image: current, violations: {} },
  outcome: {
    status: "captured",
    content: null,
    accessibility: { status: "off" },
    visual: { status: "unchanged", image: current, unstable: false }
  }
})

async function setup() {
  const objects = memoryObjects()
  const records = runsIn(objects)
  await storedBaselines(objects).updateBaselines(createRun([]), [
    { key: "button--save/default@chrome", from: null, to: { image: baseline, violations: {} } }
  ])
  const previews = new Set<string>()

  const options: Parameters<typeof pruneHistory>[1] = {
    policy: new RetentionPolicy(),
    now: Date.parse("2026-04-01"),
    baselines: () => baselineImages(objects),
    invalidate: vi.fn<(ids: readonly string[]) => Promise<void>>().mockResolvedValue(undefined),
    isIdle: async () => true,
    pullRequest: async () => ({ state: "open" }),
    hasPreview: async (id) => previews.has(id),
    removePreview: async (_number, id) => {
      previews.delete(id)
    }
  }

  async function save(id: string, number = 7, fields: Partial<RunRecord> = {}) {
    const run = {
      ...createRun([same]),
      id,
      branch: "buttons",
      commit: id,
      pullRequest: { number, title: "Buttons", url: `https://github.com/ada/shop/pull/${number}` },
      startedAt: id + "T00:00:00Z",
      ...fields
    }

    await records.started.save({ ...run, isUploadingStorybook: false, hasStopped: false })
    await records.saveRun(run)
    previews.add(id)
  }

  return { objects, records, previews, options, save, prune: () => pruneHistory(objects, options) }
}

it("looks up and rechecks matching PR numbers in their original repositories", async () => {
  const { save, prune, options, previews } = await setup()
  const paths: string[] = []

  const apiUrl = await startHost(({ url }) => {
    paths.push(url!)
    const closed = url === "/repos/ada/shop/pulls/7"

    return {
      body: JSON.stringify({
        number: 7,
        state: closed ? "closed" : "open",
        merged: false,
        closed_at: closed ? "2026-03-31T00:00:00Z" : null,
        merge_commit_sha: null
      })
    }
  })

  options.pullRequest = githubHistory({
    apiUrl: new URL(apiUrl).origin,
    repository: "ada/shop",
    readToken: async () => "test"
  }).pullRequest
  await save("2026-01-01", 7, { pullRequest: { number: 7, title: "Buttons", url: "https://github.com/ada/ui/pull/7" } })
  await save("2026-01-02")
  await prune()
  const lookups = ["/repos/ada/shop/pulls/7", "/repos/ada/ui/pulls/7"]
  expect(paths).toEqual([...lookups, ...lookups])
  expect(previews).toEqual(new Set(["2026-01-01"]))
})

it("refuses to prune when the GitHub URL disagrees with the recorded PR number", async () => {
  const { save, prune, options, previews } = await setup()
  options.pullRequest = githubHistory({ repository: "ada/shop", readToken: async () => "test" }).pullRequest
  await save("2026-01-01", 7, {
    pullRequest: { number: 7, title: "Buttons", url: "https://github.com/ada/shop/pull/8" }
  })
  await expect(prune()).rejects.toThrow("Invalid GitHub pull request URL.")
  expect(previews.size).toBe(1)
})

it("pins the latest run and latest working preview independently even for a dormant PR", async () => {
  const { records, previews, save, prune, options } = await setup()
  options.now = Date.parse("2028-01-01")
  await save("2026-01-01")
  await save("2026-01-02")
  await save("2026-01-03")
  previews.delete("2026-01-03")
  await save("2026-01-04", 8)
  await prune()
  expect(previews).toEqual(new Set(["2026-01-02", "2026-01-04"]))
  expect(await records.listIds(10, { pullRequest: 7 })).toEqual(["2026-01-03", "2026-01-02"])
  expect(await records.started.load("2026-01-01")).toBeNull()
  expect((await records.loadRun("2026-01-03"))?.results[0]?.key).toBe(same.key)
})

it("purges expired changes while shared images, baseline images and reviewer evidence survive", async () => {
  const { objects, records, previews, save, prune, options } = await setup()
  const images = imagesIn(objects)

  for (const hash of [current, gone, baseline]) {
    await images.write(hash, new Uint8Array([1]))
    await images.previews.write(hash, new Uint8Array([2]))
  }

  const reviewer = { name: "Grace", email: "grace@example.com" }
  const review = { reviewer, submittedAt: "2026-01-01", note: "fine" }
  await save("2026-01-01", 7, {
    results: [changed, same],
    pictureSizes: { [gone]: [100, 80] },
    review,
    answers: [
      { ...review, personId: "grace", verdict: "approved", decisions: { [changed.key]: { image: "accepted" } } }
    ]
  })
  await save("2026-03-15")
  await save("2026-03-16")
  await prune()
  await prune()
  expect(previews).toEqual(new Set(["2026-03-16"]))
  expect(await records.listIds(10, { branch: "buttons" })).toEqual(["2026-03-16", "2026-03-15", "2026-01-01"])
  expect(await images.read(current)).not.toBeNull()
  expect(await images.read(baseline)).not.toBeNull()
  expect(await images.read(gone)).toBeNull()
  expect(await images.previews.read(gone)).toBeNull()
  const retained = await records.loadRun("2026-01-01")
  expect(retained?.review).toMatchObject({ reviewer, submittedAt: review.submittedAt })
  expect(retained?.answers?.[0]?.decisions[changed.key]?.image).toBe("accepted")
  expect(retained?.pictureSizes?.[gone]).toBeUndefined()
  expect(options.invalidate).toHaveBeenCalledWith(["2026-01-01"])
  options.now = Date.parse("2027-01-01")
  await prune()
  expect(await records.loadRun("2026-01-01")).toBeNull()
  expect(await images.read(baseline)).not.toBeNull()
  expect(await images.read(current)).not.toBeNull()
})

it("removes merged PR images and the preview while approvals remain in the run list until the anniversary", async () => {
  const { objects, save, prune, records, options, previews } = await setup()
  const images = imagesIn(objects)
  await images.write(gone, new Uint8Array([1]))
  const review = { reviewer: { name: "Grace", email: "grace@example.com" }, submittedAt: "2026-03-31", note: "fine" }
  await save("2026-03-31", 7, { results: [changed], review })
  options.pullRequest = async () => ({ state: "merged", closedAt: "2026-03-31T00:00:00Z", commit: "merge" })
  await prune()
  expect(previews.size).toBe(0)
  expect(await images.read(gone)).toBeNull()
  expect(await records.listIds(10, { pullRequest: 7 })).toEqual(["2026-03-31"])
  expect((await records.loadRun("2026-03-31"))?.review).toEqual(review)
  options.now = Date.parse("2027-03-31")
  await prune()
  expect(await records.listIds(10, { pullRequest: 7 })).toEqual([])
  expect(await records.loadRun("2026-03-31")).toBeNull()
  expect(await objects.list("audit/", 10)).toEqual([])
})

it("retires old main metadata without deleting the stable Storybook", async () => {
  const { objects, records, prune, options } = await setup()
  await records.saveRun({ ...createRun([same]), id: "main-1" })
  await objects.write("storybooks/production/manifest.json", new Uint8Array([1]), { contentType: "application/json" })
  options.now = Date.parse("2027-01-01")
  await prune()
  expect(await records.loadRun("main-1")).toBeNull()
  expect(await objects.has("storybooks/production/manifest.json")).toBe(true)
})

it("abandons deletion while publishing, on reopening, or if a review changed underneath it", async () => {
  const { save, prune, records, options, previews } = await setup()
  await save("2026-03-31")
  options.now = Date.parse("2027-04-01")
  options.pullRequest = async () => ({ state: "closed", closedAt: "2026-03-31T00:00:00Z" })
  options.isIdle = async () => false
  await prune()
  expect(previews.size).toBe(1)
  options.isIdle = async () => true
  options.pullRequest = vi
    .fn<typeof options.pullRequest>()
    .mockResolvedValueOnce({ state: "closed", closedAt: "2026-03-31T00:00:00Z" })
    .mockResolvedValue({ state: "open" })
  await prune()
  expect(previews.size).toBe(1)
  options.pullRequest = async () => {
    await save("2026-03-31", 7, { title: "Updated" })

    return { state: "closed", closedAt: "2026-03-31T00:00:00Z" }
  }

  await prune()
  expect(await records.loadRun("2026-03-31")).not.toBeNull()
  options.pullRequest = async () => ({ state: "closed", closedAt: "2026-03-31T00:00:00Z" })
  await prune()
  expect(await records.loadRun("2026-03-31")).toBeNull()
})

it("protects recent completed runs and previews separately for each open PR", async () => {
  const { save, options, records, previews, prune } = await setup()
  options.policy = new RetentionPolicy({ openRuns: 2 })
  options.now = Date.parse("2027-04-01")

  for (const id of ["2026-01-01", "2026-01-02", "2026-01-03", "2026-01-04"]) {
    await save(id)
  }

  previews.delete("2026-01-04")
  await save("2026-01-05", 8)
  await prune()
  expect(previews).toEqual(new Set(["2026-01-03", "2026-01-05"]))
  expect(await records.listIds(10, { pullRequest: 7 })).toEqual(["2026-01-04", "2026-01-03"])
})

it("retains the backing run until a longer closed preview grace period ends", async () => {
  const { save, options, records, previews, prune } = await setup()
  options.policy = new RetentionPolicy({ closedDays: 1, closedPreviewDays: 3 })
  await save("2026-03-01")
  await save("2026-03-02")
  previews.delete("2026-03-01")
  options.pullRequest = async () => ({ state: "closed", closedAt: "2026-03-30T00:00:00Z" })
  await prune()
  expect(previews.has("2026-03-02")).toBe(true)
  expect(await records.listIds(10, { pullRequest: 7 })).toEqual(["2026-03-02", "2026-03-01"])
  options.now = Date.parse("2026-04-02T00:00:00Z")
  await prune()
  expect(previews.size).toBe(0)
  expect(await records.listIds(10, { pullRequest: 7 })).toEqual(["2026-03-02", "2026-03-01"])
})

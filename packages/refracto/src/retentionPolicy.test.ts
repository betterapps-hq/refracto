import { expect, it } from "vite-plus/test"
import { RetentionPolicy } from "./retentionPolicy.ts"

const revision = {
  startedAt: "2026-01-01T00:00:00Z",
  runIndex: 1,
  previewIndex: 1,
  mainCommits: new Set<string>(),
  pullRequest: { state: "open" as const }
}

it("applies one default cutoff and never expires the last usable run or preview of an open PR", () => {
  const policy = RetentionPolicy.fromEnvironment({ REFRACTO_RETENTION_DAYS: "", REFRACTO_CLOSED_PR_DAYS: "" })
  const cutoff = Date.parse("2026-01-31T00:00:00Z")
  expect(policy.decide(revision, cutoff - 1).removeRun).toBe(false)
  expect(policy.decide(revision, cutoff).removeRun).toBe(true)
  expect(policy.decide({ ...revision, runIndex: 0 }, cutoff)).toEqual({ removeRun: false, removePreview: true })
  expect(policy.decide({ ...revision, previewIndex: 0 }, cutoff)).toEqual({
    removeRun: false,
    removePreview: false
  })
})

it("uses a separate clock for closed PR history and waits for main even after the deadline", () => {
  const policy = RetentionPolicy.fromEnvironment({ REFRACTO_RETENTION_DAYS: "60", REFRACTO_CLOSED_PR_DAYS: "7" })
  const closedAt = "2026-02-01T00:00:00Z"
  const cutoff = Date.parse("2026-02-08T00:00:00Z")
  const closed = { ...revision, pullRequest: { state: "closed" as const, closedAt } }
  const merged = { ...revision, pullRequest: { state: "merged" as const, commit: "merge", closedAt } }

  expect(policy.decide(revision, cutoff).removeRun).toBe(false)
  expect(policy.decide(closed, cutoff - 1)).toEqual({ removeRun: false, removePreview: true })
  expect(policy.decide(closed, cutoff).removeRun).toBe(true)
  expect(policy.decide(merged, cutoff).removeRun).toBe(false)
  expect(policy.decide({ ...merged, mainCommits: new Set(["merge"]) }, cutoff).removeRun).toBe(true)
})

it.each(["-1", "1.5", "a month", " "])("rejects an invalid duration of %s before deletion", (value) => {
  expect(() => RetentionPolicy.fromEnvironment({ REFRACTO_CLOSED_PR_DAYS: value })).toThrow(/REFRACTO_CLOSED_PR_DAYS/)
})

it("rejects zero for open PRs and supports direct configuration without environment variables", () => {
  expect(() => new RetentionPolicy({ historyDays: 0 })).toThrow(/historyDays/)
  expect(new RetentionPolicy({ historyDays: 90 }).decide(revision, Date.parse("2026-02-01")).removeRun).toBe(false)
})

it("reads retention settings for a deployment once, including GitHub artifacts", () => {
  const policy = RetentionPolicy.fromEnvironment({
    REFRACTO_OPEN_PR_RUNS: "2",
    REFRACTO_OPEN_PR_PREVIEWS: "3",
    REFRACTO_CLOSED_PREVIEW_DAYS: "4",
    REFRACTO_ARTIFACT_DAYS: "5",
    REFRACTO_VERIFIED_DAYS: "6"
  })

  expect(policy.limits).toMatchObject({
    openRuns: 2,
    openPreviews: 3,
    closedPreviewDays: 4,
    artifactDays: 5,
    verifiedDays: 6
  })
  expect(policy.retainedPreviews(["run-1", "run-10", "run-3", "run-2"])).toEqual(["run-10", "run-3", "run-2"])
})

it.each(["openRuns", "openPreviews", "artifactDays", "verifiedDays"])("requires a positive %s", (key) => {
  expect(() => new RetentionPolicy({ [key]: 0 })).toThrow(key)
})

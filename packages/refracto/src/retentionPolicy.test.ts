import { expect, it } from "vite-plus/test"
import { RetentionPolicy } from "./retentionPolicy.ts"

const revision = {
  startedAt: "2026-01-01T00:00:00Z",
  runIndex: 1,
  isLatestPreview: false,
  pullRequest: { state: "open" as const }
}

it("expires only superseded screenshots after 30 days and only the superseded Storybook immediately", () => {
  const policy = RetentionPolicy.fromEnvironment({ REFRACTO_RETENTION_DAYS: "" })
  const cutoff = Date.parse("2026-01-31T00:00:00Z")
  expect(policy.decide(revision, cutoff - 1)).toEqual({ removeRun: false, removePictures: false, removePreview: true })
  expect(policy.decide(revision, cutoff)).toEqual({ removeRun: false, removePictures: true, removePreview: true })
  const later = Date.parse("2028-01-01")
  expect(policy.decide({ ...revision, runIndex: 0 }, later)).toEqual({
    removeRun: false,
    removePictures: false,
    removePreview: true
  })
  expect(policy.decide({ ...revision, isLatestPreview: true }, later)).toEqual({
    removeRun: false,
    removePictures: true,
    removePreview: false
  })
})

it("counts calendar months in UTC including leap days and short months", () => {
  const policy = new RetentionPolicy()
  const end = Date.parse("2025-02-28T12:00:00Z")
  expect(policy.historyExpired("2024-02-29T12:00:00Z", end - 1)).toBe(false)
  expect(policy.historyExpired("2024-02-29T12:00:00Z", end)).toBe(true)
  expect(policy.historyExpired("invalid", end)).toBe(false)
  const short = RetentionPolicy.fromEnvironment({ REFRACTO_HISTORY_MONTHS: "1" })
  expect(short.historyExpired("2025-01-31T12:00:00Z", end)).toBe(true)
})

it("applies separate deadlines for closed PR images, previews and run history", () => {
  const policy = RetentionPolicy.fromEnvironment({ REFRACTO_RETENTION_DAYS: "60", REFRACTO_CLOSED_PR_DAYS: "7" })
  const closedAt = "2026-02-01T00:00:00Z"
  const cutoff = Date.parse("2026-02-08T00:00:00Z")
  const closed = { ...revision, pullRequest: { state: "closed" as const, closedAt } }

  expect(policy.decide(revision, cutoff).removePictures).toBe(false)
  expect(policy.decide(closed, cutoff - 1)).toEqual({ removeRun: false, removePictures: false, removePreview: true })
  expect(policy.decide(closed, cutoff).removePictures).toBe(true)
  expect(policy.decide(closed, Date.parse("2027-01-01")).removeRun).toBe(true)
})

it.each(["-1", "1.5", "a month", " "])("rejects an invalid duration of %s before deletion", (value) => {
  expect(() => RetentionPolicy.fromEnvironment({ REFRACTO_CLOSED_PR_DAYS: value })).toThrow(/REFRACTO_CLOSED_PR_DAYS/)
})

it("rejects zero for open PRs and supports direct configuration without environment variables", () => {
  expect(() => new RetentionPolicy({ historyDays: 0 })).toThrow(/historyDays/)
  expect(new RetentionPolicy({ historyDays: 90 }).decide(revision, Date.parse("2026-02-01")).removePictures).toBe(false)
})

it("reads retention settings for a deployment once, including GitHub artifacts", () => {
  const policy = RetentionPolicy.fromEnvironment({
    REFRACTO_OPEN_PR_RUNS: "2",
    REFRACTO_CLOSED_PREVIEW_DAYS: "4",
    REFRACTO_ARTIFACT_DAYS: "5",
    REFRACTO_VERIFIED_DAYS: "6"
  })

  expect(policy.limits).toMatchObject({
    openRuns: 2,
    closedPreviewDays: 4,
    artifactDays: 5,
    verifiedDays: 6
  })
})

it.each(["historyMonths", "openRuns", "artifactDays", "verifiedDays"])("requires a positive %s", (key) => {
  expect(() => new RetentionPolicy({ [key]: 0 })).toThrow(key)
})

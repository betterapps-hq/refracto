import { z } from "zod"
import { isOnMain } from "./engine/mainBranch.ts"

const DAY = 86_400_000

const settings = z
  .object({
    historyDays: z.int().positive().default(30),
    closedDays: z.int().nonnegative().default(0),
    closedPreviewDays: z.int().nonnegative().default(0),
    openRuns: z.int().positive().default(1),
    openPreviews: z.int().positive().default(1),
    artifactDays: z.int().positive().default(3),
    verifiedDays: z.int().positive().default(7)
  })
  .strict()

export type HistoryState =
  | { state: "open" }
  | { state: "closed"; closedAt: string }
  | { state: "merged"; commit: string; closedAt: string }

type Revision = {
  pullRequest: HistoryState
  startedAt: string
  runIndex: number | null
  previewIndex: number | null
  mainCommits: ReadonlySet<string>
}

/** A deployment supplies retention limits once. The policy only needs facts about a run, never storage or a clock. */
export class RetentionPolicy {
  readonly limits: Readonly<z.output<typeof settings>>
  static readonly isOnMain = isOnMain
  static readonly compareRuns = new Intl.Collator("en", { numeric: true }).compare

  constructor(limits: z.input<typeof settings> = {}) {
    this.limits = Object.freeze(settings.parse(limits))
  }

  static fromEnvironment(environment: Readonly<Record<string, string | undefined>>) {
    const integer = (name: string) => {
      const value = environment[name]

      if (!value) {
        return undefined
      }

      if (!/^\d+$/.test(value)) {
        throw new Error(`${name} must be a whole number.`)
      }

      return Number(value)
    }

    return new RetentionPolicy({
      historyDays: integer("REFRACTO_RETENTION_DAYS"),
      closedDays: integer("REFRACTO_CLOSED_PR_DAYS"),
      closedPreviewDays: integer("REFRACTO_CLOSED_PREVIEW_DAYS"),
      openRuns: integer("REFRACTO_OPEN_PR_RUNS"),
      openPreviews: integer("REFRACTO_OPEN_PR_PREVIEWS"),
      artifactDays: integer("REFRACTO_ARTIFACT_DAYS"),
      verifiedDays: integer("REFRACTO_VERIFIED_DAYS")
    })
  }

  retainedPreviews(ids: readonly string[]) {
    return ids.toSorted(RetentionPolicy.compareRuns).reverse().slice(0, this.limits.openPreviews)
  }

  decide({ pullRequest, startedAt, runIndex, previewIndex, mainCommits }: Revision, now: number) {
    const { historyDays, closedDays, closedPreviewDays, openRuns, openPreviews } = this.limits

    if (pullRequest.state === "open") {
      const expired = Date.parse(startedAt) <= now - historyDays * DAY
      const keepRun = runIndex !== null && runIndex < openRuns
      const keepPreview = previewIndex !== null && previewIndex < openPreviews

      return { removeRun: expired && !keepRun && !keepPreview, removePreview: !keepPreview }
    }

    const promoted = pullRequest.state === "closed" || mainCommits.has(pullRequest.commit)
    const closed = Date.parse(pullRequest.closedAt)
    const removePreview = closed <= now - closedPreviewDays * DAY
    // A preview needs its run metadata until maintenance can remove the manifest.
    const removeRun = promoted && closed <= now - closedDays * DAY && (previewIndex === null || removePreview)

    return { removeRun, removePreview }
  }
}

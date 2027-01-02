import { z } from "zod"
import { isOnMain } from "./engine/mainBranch.ts"

const DAY = 86_400_000

const settings = z
  .object({
    historyMonths: z.int().positive().default(12),
    historyDays: z.int().positive().default(30),
    closedDays: z.int().nonnegative().default(0),
    closedPreviewDays: z.int().nonnegative().default(0),
    openRuns: z.int().positive().default(1),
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
  isLatestPreview: boolean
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
      historyMonths: integer("REFRACTO_HISTORY_MONTHS"),
      historyDays: integer("REFRACTO_RETENTION_DAYS"),
      closedDays: integer("REFRACTO_CLOSED_PR_DAYS"),
      closedPreviewDays: integer("REFRACTO_CLOSED_PREVIEW_DAYS"),
      openRuns: integer("REFRACTO_OPEN_PR_RUNS"),
      artifactDays: integer("REFRACTO_ARTIFACT_DAYS"),
      verifiedDays: integer("REFRACTO_VERIFIED_DAYS")
    })
  }

  static latestPreview(ids: readonly string[]) {
    return ids.toSorted(RetentionPolicy.compareRuns).at(-1)
  }

  /** Expire on the same UTC date, or the last day of a shorter month. */
  historyExpired(startedAt: string, now: number) {
    const end = new Date(startedAt)
    const date = end.getUTCDate()
    end.setUTCMonth(end.getUTCMonth() + this.limits.historyMonths + 1, 0)
    end.setUTCDate(Math.min(date, end.getUTCDate()))

    return end.getTime() <= now
  }

  decide({ pullRequest, startedAt, runIndex, isLatestPreview }: Revision, now: number) {
    const { historyDays, closedDays, closedPreviewDays, openRuns } = this.limits
    const expired = this.historyExpired(startedAt, now)

    if (pullRequest.state === "open") {
      const old = Date.parse(startedAt) <= now - historyDays * DAY
      const keepRun = runIndex !== null && runIndex < openRuns

      return {
        removeRun: expired && !keepRun && !isLatestPreview,
        removePictures: (old || expired) && !keepRun,
        removePreview: !isLatestPreview
      }
    }

    const closed = Date.parse(pullRequest.closedAt)

    return {
      removeRun: expired,
      removePictures: expired || closed <= now - closedDays * DAY,
      removePreview: expired || closed <= now - closedPreviewDays * DAY
    }
  }
}

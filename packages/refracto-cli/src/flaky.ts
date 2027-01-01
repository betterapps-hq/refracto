import type { RunRecord } from "@better-apps/refracto/contracts/runRecord"
import { plural } from "@better-apps/refracto/plural"

export interface FlakyFlags {
  /** Takes the mark away. */
  off?: boolean
  json?: boolean
}

/** Sets stories of the newest run aside that change on their own, or takes them back. */
export function findUnmarked({ results }: RunRecord, storyIds: readonly string[], isFlaky: boolean): string[] {
  return storyIds.filter((id) =>
    results.some((result) => result.storyId === id && (result.isFlaky ?? false) !== isFlaky)
  )
}

export function describeMark(count: number, isFlaky: boolean): string {
  const stories = plural(count, "story", "stories")

  return isFlaky ? `Marked ${stories} as flaky` : `Took the flaky mark off ${stories}`
}

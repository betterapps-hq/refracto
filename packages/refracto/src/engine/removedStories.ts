import type { BaselineManifest } from "../contracts/baselines.ts"
import { parseKey } from "../contracts/captureMode.ts"
import type { StoryIdentity, StoryResult } from "../contracts/runRecord.ts"

export function* findRemovedStories(manifest: BaselineManifest | null, plan: readonly StoryIdentity[]) {
  const planned = new Set(plan.map(({ key }) => key))

  const entries = manifest?.entries ?? {}

  for (const key in entries) {
    if (Object.hasOwn(entries, key) && !planned.has(key)) {
      const baseline = entries[key]!
      const { storyId, mode } = parseKey(key)
      yield {
        key,
        storyId,
        title: storyId,
        name: "",
        mode,
        file: null,
        hasTest: false,
        durationMs: 0,
        baseline,
        acceptedViolations: baseline.violations,
        outcome: { status: "removed" },
        decisions: { image: null, violations: null }
      } satisfies StoryResult
    }
  }
}

import type { RecordStore } from "../contracts/recordStore.ts"
import type { RunRecord } from "../contracts/runRecord.ts"
import { memoryRecords } from "./memoryRecords.ts"
import { createResult, createRun } from "./results.ts"

/** The story that fails, where there is one. */
export const BROKEN = "broken"

/** A run on a branch of a repository where the pictures of these stories changed. */
export async function changedCards(
  storyIds: readonly string[] = ["card", "icon"],
  { hasFailure = false, oldImage = "old" } = {}
) {
  const records: RecordStore = memoryRecords()

  const broken = createResult({
    key: `${BROKEN}/default`,
    storyId: BROKEN,
    outcome: { status: "failed", reason: "play", message: "It didn’t open.", image: null, content: null }
  })

  const run: RunRecord = {
    ...createRun([
      ...storyIds.map((storyId) =>
        createResult({
          key: `${storyId}/default`,
          storyId,
          baseline: { image: oldImage, violations: {} },
          outcome: {
            status: "captured",
            visual: {
              status: "changed",
              image: "new",
              baseline: oldImage,
              comparison: { status: "unavailable" },
              unstable: false
            },
            accessibility: { status: "off" },
            content: null
          }
        })
      ),
      ...(hasFailure ? [broken] : [])
    ]),
    id: "2026-03-02T10-00-00-5123-1Z",
    branch: "cards"
  }

  await records.saveRun(run)
  await records.updateBaselines(
    run,
    run.results.flatMap(({ key, baseline }) => (baseline ? [{ key, from: null, to: baseline }] : []))
  )

  const readImages = async () => {
    const { entries = {} } = (await records.loadBaselines(run)) ?? {}

    return Object.fromEntries(Object.entries(entries).map(([key, { image }]) => [key.split("/")[0], image]))
  }

  return { records, run, readImages }
}

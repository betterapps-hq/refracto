import type { RunRecord } from "@better-apps/refracto/contracts/runRecord"
import { listChangedStories, listStoriesSetAside } from "@better-apps/refracto/review/local/describeChanges"

/** Whether the review app has a page for the story. It leaves out runs of only a few stories, and stories without a change. */
export function hasStoryPage(run: RunRecord, storyId: string): boolean {
  return (
    !run.onlyStories &&
    [...listChangedStories(run), ...listStoriesSetAside(run)].some(([result]) => result?.storyId === storyId)
  )
}

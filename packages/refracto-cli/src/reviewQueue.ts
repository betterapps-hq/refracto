import type { RunRecord, StoryResult } from "@better-apps/refracto/contracts/runRecord"
import { needsReview, type ReviewPart } from "@better-apps/refracto/engine/gate"

const isOpen = (result: StoryResult, part: ReviewPart) => needsReview(result, part) && result.decisions[part] === null

export const hasQuestions = (run: RunRecord) =>
  run.results.some((result) => isOpen(result, "image") || isOpen(result, "violations"))

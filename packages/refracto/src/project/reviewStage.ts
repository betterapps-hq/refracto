import {
  describeCapturing,
  describeEnd,
  describeReview,
  describeStopped,
  type CommentSubject
} from "../adapters/reviewComment.ts"
import type { ReviewComment, ReviewStatus } from "../contracts/pullRequests.ts"
import type { RunSummary } from "../contracts/reporter.ts"
import type { SlicedRun } from "../contracts/slicedRun.ts"
import { gatherSummary } from "../engine/gate.ts"
import { gather } from "../slicedRun.ts"

export type Stage =
  | { name: "capturing" }
  | { name: "finished"; summary: RunSummary }
  | { name: "stopped"; reason: string; logUrl: string }

export const finish = async (run: SlicedRun): Promise<Stage> => ({
  name: "finished",
  summary: await gather(run, gatherSummary())
})

export function describeStage(stage: Stage, subject: CommentSubject): ReviewComment {
  if (stage.name === "capturing") {
    return describeCapturing(subject)
  }

  if (stage.name === "stopped") {
    return describeStopped(subject, stage.logUrl)
  }

  return stage.summary.passed ? describeEnd(subject, stage.summary) : describeReview(subject, stage.summary)
}

export function describeStatus(stage: Stage, address: string): Omit<ReviewStatus, "name"> {
  if (stage.name === "capturing") {
    return { state: "pending", description: "Taking pictures", url: address }
  }

  if (stage.name === "stopped") {
    return { state: "error", description: stage.reason, url: stage.logUrl }
  }

  return stage.summary.passed
    ? { state: "success", description: "Nothing to review", url: address }
    : { state: "pending", description: "Waiting for a review", url: address }
}

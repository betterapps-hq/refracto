import { findCheck, listJobIds } from "../../../../review/findJob.ts"
import type { LastSteps } from "../../../../review/model.ts"
import { nameJob } from "../../../../review/writeWorkflow.ts"

/** The last job of Refracto's own workflow. It fails while something waits for a review. */
const RESULT = "Result"

export interface CheckState {
  /** What GitHub calls it, such as "design-system / Result". */
  name: string | null
  /** A workflow can run on the default branch without a setup pull request. */
  merge: "pending" | "merged" | "unnecessary"
  /** Whether nothing gets into the main branch without it. */
  isRequired: boolean
}

export function describeCheck(steps: LastSteps): CheckState {
  const { workflowFile, address, folder, requiredChecks } = steps
  const job = workflowFile === null ? null : findCheck(workflowFile, address, folder)
  const merge = mergeStep(steps, job)
  const onMain = merge !== "pending"

  // Predict the generated job only for a setup branch. A custom workflow may use a different check.
  const name = onMain ? job : `${nameJob(folder, workflowFile === null ? [] : listJobIds(workflowFile))} / ${RESULT}`

  return { name, merge, isRequired: job !== null && requiredChecks.includes(job) }
}

function mergeStep(steps: LastSteps, job: string | null): CheckState["merge"] {
  if (steps.branch === steps.mainBranch) {
    return "unnecessary"
  }

  if (steps.merge || (steps.pullRequest && job)) {
    return "merged"
  }

  return job || (steps.hasRunOnMain && !steps.pullRequest) ? "unnecessary" : "pending"
}

/** Only prompt for a missing required check when we can identify it. */
export function blocksNothing(steps: LastSteps): boolean {
  const { name, isRequired, merge } = describeCheck(steps)

  return steps.approval !== null && !isRequired && name !== null && !(steps.hasRunOnMain && merge === "pending")
}

/** Where someone finds the pull request of a branch, while nobody knows its number. */
export function pullRequestUrl({ pullRequest, repositoryUrl, branch }: LastSteps): string {
  return pullRequest?.url ?? `${repositoryUrl}/pulls?${new URLSearchParams({ q: `is:pr head:${branch}` })}`
}

export const branchRulesUrl = ({ repositoryUrl }: LastSteps) => `${repositoryUrl}/settings/rules`

/** What someone sends to a person who can change the rules of the repository. */
export function askForCheck(check: string | null, { mainBranch, repository }: LastSteps): string {
  const subject = check === null ? "the Refracto check" : `“${check}”`

  return `Could you make ${subject} a required check on ${mainBranch} in ${repository}? Then no visual change gets merged before someone has looked at it.`
}

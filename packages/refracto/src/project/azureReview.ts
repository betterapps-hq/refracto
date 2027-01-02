import { readAzureBuild, type AzureProject } from "../adapters/azure/build.ts"
import { azurePullRequests, type AzurePullRequest } from "../adapters/azure/pullRequests.ts"
import type { RunStore } from "../contracts/recordStore.ts"
import { runAddress } from "../reviewAddress.ts"
import { headOf } from "../slicedRun.ts"
import { describeStage, describeStatus, finish, type Stage } from "./reviewStage.ts"

interface ReviewTarget extends AzurePullRequest {
  /** Saved by the trusted publisher alongside the verified build and iteration. */
  commit: string
  branch: string
  dashboardUrl?: string
  buildUrl: string
  succeeded: boolean
  hasStorybook: boolean
}

interface SavedBuild {
  number: number
  commit: string
  mergeCommit: string
  buildId: number
  iteration: number
  dashboardUrl?: string
  hasStorybook: boolean
}

/** Resolve the binding from the project's private storage, never the uploaded report. */
export function azureReviewPublisher(project: AzureProject, lookup: (id: string) => Promise<SavedBuild | null>) {
  return async (records: RunStore, id: string) => {
    const saved = await lookup(id)

    if (!saved) {
      return
    }

    const build = await readAzureBuild(project, saved.buildId)

    if (
      build.iteration !== saved.iteration ||
      build.commit !== saved.commit ||
      build.mergeCommit !== saved.mergeCommit ||
      build.number !== saved.number
    ) {
      return
    }

    await azureReview(records, {
      ...build,
      ...(saved.dashboardUrl && { dashboardUrl: saved.dashboardUrl }),
      hasStorybook: saved.hasStorybook
    }).publish(id)
  }
}

/** The trusted dashboard owns both the connection and the decision. No pipeline-supplied verdict is accepted. */
export function azureReview(records: RunStore, target: ReviewTarget) {
  const pullRequests = azurePullRequests(target)

  async function progress(failed: boolean) {
    const { buildUrl, commit, branch } = target

    const stage: Stage = failed
      ? { name: "stopped", reason: "Capture failed. Check the Azure build.", logUrl: buildUrl }
      : { name: "capturing" }

    await pullRequests.showStatus(commit, { name: "review", ...describeStatus(stage, buildUrl) })

    const comment = describeStage(stage, { id: "", branch, commit, dashboardUrl: buildUrl, hasStorybook: false })
    comment.link = { label: "Open the Azure build", url: buildUrl }
    await pullRequests.comment({ branch, commit }, comment, { isOnlyUpdate: !failed })
  }

  async function publish(id: string) {
    if (!target.succeeded) {
      throw new Error("Wait for a successful Azure validation build before publishing a review.")
    }

    const [run] = await records.openRuns(1, { pullRequest: target.number })

    if (!run) {
      return
    }

    const head = headOf(run)

    if (head.id !== id || head.commit !== target.commit || head.pullRequest?.number !== target.number) {
      return
    }

    const stage = await finish(run)
    const { dashboardUrl, hasStorybook, buildUrl } = target

    const subject = {
      id,
      branch: head.branch,
      commit: head.commit,
      dashboardUrl: dashboardUrl ?? buildUrl,
      hasStorybook
    }

    if (!(await pullRequests.find(head))) {
      return
    }

    if (stage.name !== "finished" || !stage.summary.total) {
      throw new Error("The run has no results to review.")
    }

    const status = describeStatus(stage, dashboardUrl ? runAddress(dashboardUrl, id) : buildUrl)
    const content = describeStage(stage, subject)

    if (!dashboardUrl) {
      content.link = { label: "Open the Azure build", url: buildUrl }
      content.storybookUrl = null
      content.listed = [...content.pictured, ...content.listed].map((story) => ({ ...story, url: buildUrl }))
      content.pictured = []

      if (content.more) {
        content.more.url = buildUrl
      }
    }

    await pullRequests.showStatus(head.commit, { name: "review", ...status })
    await pullRequests.comment(head, content, { isOnlyUpdate: false })
  }

  return { publish, started: () => progress(false), failed: () => progress(true) }
}

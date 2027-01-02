import { z } from "zod"
import { azureApi, azureRoot, currentPr, iterations, segment, type AzurePullRequest } from "./pullRequests.ts"

export interface AzureProject extends Pick<
  AzurePullRequest,
  "organization" | "project" | "repository" | "publisherId" | "readToken"
> {
  pipeline: number
  targetBranch?: string
}

export class SupersededBuild extends Error {}

const buildSchema = z.object({
  id: z.int().positive(),
  definition: z.object({ id: z.int() }),
  repository: z.object({ id: z.string(), type: z.literal("TfsGit") }),
  reason: z.literal("pullRequest"),
  sourceBranch: z.string().regex(/^refs\/pull\/[1-9]\d*\/merge$/),
  sourceVersion: z.string().min(1),
  queueTime: z.iso.datetime(),
  status: z.string(),
  result: z.string().optional()
})

/** Azure checks out a synthetic merge. Only Azure's record of the PR identifies the actual head being reviewed. */
export async function readAzureBuild(project: AzureProject, buildId: number) {
  const root = azureRoot(project)
  const request = azureApi(root + "/_apis", project.readToken)
  const build = buildSchema.parse(await (await request("/build/builds/" + z.int().positive().parse(buildId))).json())

  if (build.id !== buildId || build.definition.id !== project.pipeline || build.repository.id !== project.repository) {
    throw new Error("This build belongs to a different Azure pipeline or repository.")
  }

  const number = Number(build.sourceBranch.split("/")[2])
  const path = "/git/repositories/" + segment(project.repository) + "/pullRequests/" + number
  const pr = currentPr.parse(await (await request(path)).json())

  const latest = iterations
    .parse(await (await request(path + "/iterations")).json())
    .value.sort((a, b) => b.id - a.id)[0]

  const commit = pr.lastMergeSourceCommit?.commitId

  if (
    pr.targetRefName !== "refs/heads/" + (project.targetBranch ?? "main") ||
    !commit ||
    !latest ||
    pr.status !== "active" ||
    pr.lastMergeCommit?.commitId !== build.sourceVersion ||
    latest.sourceRefCommit.commitId !== commit ||
    !pr.sourceRefName.startsWith("refs/heads/")
  ) {
    throw new SupersededBuild("The pull request has moved on from this build.")
  }

  const recent = await request(
    "/build/builds?definitions=" +
      project.pipeline +
      "&branchName=" +
      encodeURIComponent(build.sourceBranch) +
      "&queryOrder=queueTimeDescending&$top=1"
  )

  const latestBuild = z.object({ value: z.array(z.object({ id: z.int() })) }).parse(await recent.json()).value[0]

  if (latestBuild?.id !== build.id) {
    throw new SupersededBuild("A newer Azure validation build has replaced this one.")
  }

  return {
    ...project,
    buildId,
    title: pr.title,
    queued: build.queueTime,
    completed: build.status === "completed",
    number,
    iteration: latest.id,
    commit,
    mergeCommit: build.sourceVersion,
    branch: pr.sourceRefName.slice("refs/heads/".length),
    buildUrl: root + "/_build/results?buildId=" + buildId + "&view=results",
    succeeded: build.status === "completed" && build.result === "succeeded"
  }
}

import { z } from "zod"
import type { PullRequests, ReviewComment } from "../../contracts/pullRequests.ts"

export const currentPr = z.object({
  status: z.string(),
  title: z.string(),
  sourceRefName: z.string(),
  targetRefName: z.string(),
  lastMergeCommit: z.object({ commitId: z.string() }).optional(),
  lastMergeSourceCommit: z.object({ commitId: z.string() }).optional()
})

export const iterations = z.object({
  value: z.array(z.object({ id: z.int().positive(), sourceRefCommit: z.object({ commitId: z.string() }) }))
})

const threads = z.object({
  value: z.array(
    z.object({
      id: z.int(),
      isDeleted: z.boolean().optional(),
      comments: z
        .array(
          z.object({
            id: z.int(),
            author: z.object({ id: z.string() }),
            isDeleted: z.boolean().optional(),
            content: z.string().nullish()
          })
        )
        .nullish()
    })
  )
})

/** Resolve these from trusted project settings and the validated build, never from the PR's report. */
export interface AzurePullRequest {
  organization: string
  project: string
  repository: string
  number: number
  iteration: number
  mergeCommit?: string
  publisherId: string
  readToken: () => Promise<string>
}

export function segment(value: string) {
  if (!value || value === "." || value === "..") {
    throw new Error("Select an Azure DevOps organization, project and repository.")
  }

  return encodeURIComponent(value)
}

export function azureRoot({ organization, project }: Pick<AzurePullRequest, "organization" | "project">) {
  return "https://dev.azure.com/" + segment(organization) + "/" + segment(project)
}

type Update =
  | { content: string }
  | { comments: { parentCommentId: number; content: string; commentType: number }[]; status: number }
  | {
      context: { genre: string; name: string }
      iterationId: number
      state: string
      description: string
      targetUrl: string
    }

export function azureAuthorization(token: string) {
  return token.startsWith("Basic ") ? token : "Bearer " + token
}

export function azureApi(endpoint: string, readToken: AzurePullRequest["readToken"]) {
  return async function request(path: string, method = "GET", body?: Update): Promise<Response> {
    const response = await fetch(endpoint + path + (path.includes("?") ? "&" : "?") + "api-version=7.1", {
      method,
      redirect: "error",
      headers: {
        authorization: azureAuthorization(await readToken()),
        "content-type": "application/json",
        "x-tfs-fedauthredirect": "Suppress",
        "x-vss-forcemsapassthrough": "true"
      },
      ...(body && { body: JSON.stringify(body) })
    })

    if (!response.ok) {
      throw new Error(`Azure DevOps rejected ${method} ${path || "pull request"} (HTTP ${response.status}).`)
    }

    return response
  }
}

/** Source branch and commit alone can identify several PRs. Bind writes to one iteration, even after a force push. */
export function azurePullRequests(options: AzurePullRequest): PullRequests {
  const { number, iteration, publisherId } = options
  const root = azureRoot(options)
  const repo = segment(options.repository)
  const endpoint = root + "/_apis/git/repositories/" + repo + "/pullRequests/" + number
  const url = root + "/_git/" + repo + "/pullrequest/" + number
  const mark = "<!-- refracto-review -->"

  const request = azureApi(endpoint, options.readToken)

  async function current(commit: string, branch?: string) {
    const pr = currentPr.parse(await (await request("")).json())

    if (
      (options.mergeCommit && options.mergeCommit !== pr.lastMergeCommit?.commitId) ||
      pr.status !== "active" ||
      pr.lastMergeSourceCommit?.commitId !== commit ||
      (branch !== undefined && pr.sourceRefName !== "refs/heads/" + branch)
    ) {
      return null
    }

    const latest = iterations.parse(await (await request("/iterations")).json()).value.sort((a, b) => b.id - a.id)[0]

    return latest?.id === iteration && latest.sourceRefCommit.commitId === commit
      ? { number, title: pr.title, url }
      : null
  }

  return {
    find: ({ branch, commit }) => current(commit, branch),
    async showStatus(commit, status) {
      if (!(await current(commit))) {
        return
      }

      await request("/statuses", "POST", {
        context: { genre: "Refracto", name: status.name },
        iterationId: iteration,
        state: status.state === "success" ? "succeeded" : status.state,
        description: status.description,
        targetUrl: status.url
      })
    },
    async comment(change, comment, { isOnlyUpdate }) {
      const { value } = threads.parse(await (await request("/threads")).json())

      const thread = value.find((t) => {
        const first = t.comments?.[0]

        return (
          !t.isDeleted &&
          first &&
          !first.isDeleted &&
          first.author.id === publisherId &&
          first.content?.startsWith(mark)
        )
      })

      const first = thread?.comments?.[0]
      const content = mark + "\n" + drawComment(comment)

      if (first?.content === content || (!first && isOnlyUpdate) || !(await current(change.commit, change.branch))) {
        return
      }

      if (thread && first) {
        await request(`/threads/${thread.id}/comments/${first.id}`, "PATCH", { content })
      } else {
        await request("/threads", "POST", {
          comments: [{ parentCommentId: 0, content, commentType: 1 }],
          status: 4
        })
      }
    }
  }
}

// Titles and story names can include mentions, links, HTML and line breaks supplied by a contributor.
function plain(value: string) {
  return value.replaceAll(/[\r\n]/g, " ").replaceAll(/[^\p{L}\p{N} %.,-]/gu, (char) => "&#" + char.codePointAt(0) + ";")
}

function link(label: string, address: string) {
  const url = new URL(address)

  if (url.protocol !== "https:") {
    throw new Error("Use an HTTPS review URL.")
  }

  return "[" + plain(label) + "](" + url.href.replaceAll("(", "%28").replaceAll(")", "%29") + ")"
}

function drawComment(comment: ReviewComment) {
  const { title, commit, link: action, storybookUrl, pictured, listed, more, note } = comment

  return [
    "**Refracto** — " + plain(title) + " (" + plain(commit) + ")",
    link(action.label, action.url),
    ...(storybookUrl ? [link("Open Storybook", storybookUrl)] : []),
    ...[...pictured, ...listed].map((story) => {
      const details = [...story.tags.map((tag) => tag.label), story.difference].filter(Boolean).join(", ")

      return link(story.component + " / " + story.name, story.url) + " " + plain(details)
    }),
    ...pictured.flatMap((story) => [
      ...(story.before ? [link("Before", story.before)] : []),
      link("After", story.after)
    ]),
    ...(more ? [link(more.count + " more", more.url)] : []),
    ...(note ? [plain(note)] : [])
  ].join("\n\n")
}

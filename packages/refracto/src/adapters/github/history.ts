import { z } from "zod"
import type { PullRequestLink } from "../../contracts/runRecord.ts"
import type { HistoryState } from "../../retentionPolicy.ts"
import { checkAnswer, githubApi, type GithubApiOptions } from "./api.ts"

export function githubHistory(options: GithubApiOptions) {
  const send = githubApi(options)

  return {
    async pullRequest(this: void, { number, url }: PullRequestLink): Promise<HistoryState> {
      const match = /^https:\/\/github\.com\/([\w-]+\/(?!\.{1,2}\/)[\w.-]+)\/pull\/(\d+)$/i.exec(url)

      if (!match || match[2] !== String(number)) {
        throw new Error("Invalid GitHub pull request URL.")
      }

      const read = githubApi({ ...options, repository: match[1]! })
      const response = await read(`pulls/${number}`)
      await checkAnswer(response)

      const details = z
        .object({
          number: z.literal(number),
          state: z.enum(["open", "closed"]),
          merged: z.boolean(),
          closed_at: z.iso.datetime().nullable(),
          merge_commit_sha: z.string().nullable()
        })
        .parse(await response.json())

      if (details.state === "open") {
        return { state: "open" }
      }

      if (!details.closed_at) {
        throw new Error("Missing PR closure time.")
      }

      if (!details.merged) {
        return { state: "closed", closedAt: details.closed_at }
      }

      if (!details.merge_commit_sha) {
        throw new Error("Missing merge commit.")
      }

      return { state: "merged", commit: details.merge_commit_sha, closedAt: details.closed_at }
    },
    async isIdle() {
      for (const workflow of ["refracto.yml", "refracto-publish.yml"]) {
        for (const status of ["in_progress", "queued"]) {
          const response = await send(`actions/workflows/${workflow}/runs?status=${status}&per_page=1`)
          await checkAnswer(response)

          if (z.object({ total_count: z.int() }).parse(await response.json()).total_count !== 0) {
            return false
          }
        }
      }

      return true
    }
  }
}

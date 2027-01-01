import { ACTION_REPOSITORY } from "./workflowPath.ts"

const KEY = /^(\s+)(?:-\s+)?(["']?)([\w-]+)\2\s*:\s*(.*)$/

/** The published workflow, and the one of a repository that has a copy. */
function isWorkflow(value: string): boolean {
  return (
    value.startsWith(`${ACTION_REPOSITORY}/.github/workflows/review.yml@`) ||
    /\/refracto-review\.yml(?:@|$)/.test(value)
  )
}

interface Job {
  id: string
  indent: string
  /** What GitHub shows instead of the ID. */
  name: string | null
  isOurs: boolean
  /** A workflow has its own Result job. A step uses the caller's check. */
  usesAction: boolean
  folders: string[]
}

/**
 * Finds the job in a workflow file that sends its runs to a project, and what GitHub calls it. The address is what the
 * project's own ends with, such as `/projects/shop`.
 */
export function findCheck(file: string, address: string): string | null {
  const job = readJobs(file, address).find(({ isOurs }) => isOurs)

  if (!job) {
    return null
  }

  const name = job.name ?? job.id

  return job.usesAction ? name : `${name} / Result`
}

/** Whether a workflow file has a job that takes the pictures of a folder already. */
export function hasJobFor(file: string, folder: string): boolean {
  return readJobs(file, "").some((job) => job.folders.includes(folder))
}

export function listJobIds(file: string): string[] {
  return readJobs(file, "").map(({ id }) => id)
}

function readJobs(file: string, address: string): Job[] {
  const jobs: Job[] = []
  let isInJobs = false
  /** How far the settings of the current job are indented. */
  let inner: string | null = null

  let current: "action" | "workflow" | null = null

  for (const line of file.split(/\r?\n/)) {
    if (/^[^\s#]/.test(line)) {
      isInJobs = line.startsWith("jobs:")
    }

    const [, indent = "", , key = "", text = ""] = (isInJobs && KEY.exec(line)) || []
    const job = jobs.at(-1)

    if (!key) {
      continue
    }

    if (!job || indent === job.indent) {
      jobs.push({ id: key, indent, name: null, isOurs: false, usesAction: false, folders: [] })
      inner = null
      current = null

      continue
    }

    inner ??= indent
    const value = readValue(text)

    if (key === "name" && indent === inner) {
      job.name = value
    }

    if (line.trimStart().startsWith("- ")) {
      current = null
    }

    if (key === "uses") {
      if (value.startsWith(`${ACTION_REPOSITORY}@`)) {
        current = "action"
      } else {
        current = isWorkflow(value) ? "workflow" : null
      }

      if (current) {
        job.folders.push("")
      }
    }

    if (key === "folder" && current) {
      job.folders[job.folders.length - 1] = value.replace(/^\.?\/|^\.$|\/$/g, "")
    }

    if (key === "dashboard" && address !== "" && value.replace(/\/$/, "").endsWith(address)) {
      job.isOurs = true
      job.usesAction = current === "action"
    }
  }

  return jobs
}

/** Without quotes, and without a comment after it. */
function readValue(text: string): string {
  const single = /^'((?:[^']|'')*)'/.exec(text)?.[1]?.replaceAll("''", "'")

  return single ?? /^"([^"]*)"/.exec(text)?.[1] ?? text.replace(/\s+#.*$/, "").trim()
}

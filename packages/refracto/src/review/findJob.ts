import { ACTION_REPOSITORY } from "./workflowPath.ts"

const KEY = /^(\s+)(?:-\s+)?(["']?)([\w-]+)\2\s*:\s*(.*)$/

/** The published workflow, and the one of a repository that has a copy. */
function isWorkflow(value: string): boolean {
  return (
    value.startsWith(`${ACTION_REPOSITORY}/.github/workflows/review.yml@`) ||
    /\/refracto-review\.yml(?:@|$)/.test(value)
  )
}

interface Capture {
  folder: string
  usesAction: boolean
  hasProject: boolean
}

interface Job {
  id: string
  indent: string
  /** What GitHub shows instead of the ID. */
  name: string | null
  isOurs: boolean
  /** A workflow has its own Result job. A step uses the caller's check. */
  usesAction: boolean
  captures: Capture[]
}

/**
 * Finds the job in a workflow file that sends its runs to a project, and what GitHub calls it. The address is what the
 * project's own ends with, such as `/projects/shop`.
 */
export function findCheck(file: string, address: string, folder?: string): string | null {
  const jobs = readJobs(file, address)
  const explicit = jobs.find(({ isOurs }) => isOurs)

  if (explicit) {
    return checkName(explicit, explicit.usesAction)
  }

  // Projects configured by init only name their Storybook folder in the capture workflow.
  for (const job of jobs) {
    const match = job.captures.find((capture) => !capture.hasProject && capture.folder === folder)

    if (match) {
      return checkName(job, match.usesAction)
    }
  }

  return null
}

function checkName(job: Job, usesAction: boolean) {
  const name = job.name ?? job.id

  return usesAction ? name : `${name} / Result`
}

/** Whether a workflow file has a job that takes the pictures of a folder already. */
export function hasJobFor(file: string, folder: string): boolean {
  return readJobs(file, "").some((job) => job.captures.some((capture) => capture.folder === folder))
}

export function listJobIds(file: string): string[] {
  return readJobs(file, "").map(({ id }) => id)
}

function readJobs(file: string, address: string): Job[] {
  const jobs: Job[] = []
  let isInJobs = false
  /** How far the settings of the current job are indented. */
  let inner: string | null = null

  let current: Capture | null = null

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
      jobs.push({ id: key, indent, name: null, isOurs: false, usesAction: false, captures: [] })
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
      const usesAction = value.startsWith(`${ACTION_REPOSITORY}@`)
      current = usesAction || isWorkflow(value) ? { folder: "", usesAction, hasProject: false } : null

      if (current) {
        job.captures.push(current)
      }
    }

    if (key === "folder" && current) {
      current.folder = value.replace(/^\.?\/|^\.$|\/$/g, "")
    }

    if (current && (key === "project-id" || (key === "dashboard" && value.includes("/projects/")))) {
      current.hasProject = true
    }

    if (
      address !== "" &&
      ((key === "dashboard" && value.replace(/\/$/, "").endsWith(address)) ||
        (key === "project-id" && address.endsWith(`/projects/${value}`)))
    ) {
      job.isOurs = true
      job.usesAction = current?.usesAction ?? false
    }
  }

  return jobs
}

/** Without quotes, and without a comment after it. */
function readValue(text: string): string {
  const single = /^'((?:[^']|'')*)'/.exec(text)?.[1]?.replaceAll("''", "'")

  return single ?? /^"([^"]*)"/.exec(text)?.[1] ?? text.replace(/\s+#.*$/, "").trim()
}

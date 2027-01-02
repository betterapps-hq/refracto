export const MANAGED = "https://app.refracto.dev"

export function isProjectId(value: string) {
  return /^[a-z0-9]{1,20}$/.test(value)
}

/** Project IDs are public. Only an authenticated request grants access to a project. */
export function projectAddress(id: string, dashboard = MANAGED): string {
  const origin = dashboardAddress(dashboard)

  if (!isProjectId(id) || !origin || findProjectId(origin)) {
    throw new Error("Use the dashboard’s HTTPS origin and a project ID of up to 20 lowercase letters or digits.")
  }

  return `${origin}/projects/${id}`
}

/** Finds the project's ID in the address of a dashboard that has several, such as `https://refracto.example.com/projects/shop`. */
export function findProjectId(dashboardUrl: string): string | null {
  return /\/projects\/([a-z\d]+)$/.exec(dashboardUrl)?.[1] ?? null
}

/** Where the hosted dashboard shows a run. */
export function runAddress(dashboardUrl: string, runId: string): string {
  return `${dashboardUrl}/runs/${runId}`
}

/** Where the hosted dashboard opens the Storybook of a run. */
export function storybookAddress(dashboardUrl: string, runId: string): string {
  return `${dashboardUrl}/storybooks/${runId}/`
}

/** Where a story opens in the review of a run, so that it can be approved. */
export function storyAddress(address: string, storyId: string): string {
  return `${address}/${encodeURIComponent(storyId)}`
}

/** Farm routes are relative to the server origin. Never put credentials or query strings into a workflow. */
export function isFarmAddress(value: string): boolean {
  const url = URL.parse(value)

  return url?.protocol === "https:" && url.origin === value.replace(/\/$/, "")
}

/** A single-project dashboard uses its origin. Shared dashboards include the project ID. */
export function dashboardAddress(value: string): string | null {
  const url = URL.parse(value)
  const address = value.replace(/\/$/, "")

  return url?.protocol === "https:" &&
    /^\/(?:projects\/[a-z0-9]{1,20}\/?)?$/.test(url.pathname) &&
    address === (url.origin + url.pathname).replace(/\/$/, "")
    ? address
    : null
}

/** Keep public project links and identity audiences separate from the data API. */
export function projectApi(address: string) {
  const url = new URL(address)

  return url.origin + "/api" + (url.pathname === "/" ? "" : url.pathname)
}

export const SETUPS = /^\/api\/projects\/([a-z\d]{1,20})(?:\/(first-run|pull-request|setup|usage))?$/
export const PROJECT_LISTS = /^\/api\/projects(?:\/teams\/([\w-]+))?$/
const PROJECT_DATA = /^\/api\/projects\/([a-z\d]{1,20})(\/.+)$/

/** Only resources within an open project are passed to its review handler. */
export function projectResource(pathname: string) {
  const scoped = PROJECT_DATA.exec(pathname)

  return scoped && !PROJECT_LISTS.test(pathname) && !SETUPS.test(pathname)
    ? { id: scoped[1]!, path: "/api" + scoped[2] }
    : null
}

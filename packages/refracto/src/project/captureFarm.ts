import path from "node:path"
import { z } from "zod"
import type { CaptureFarm } from "../contracts/captureFarm.ts"
import { farmAt } from "../farm/farmAt.ts"
import { isFarmAddress, MANAGED, projectAddress } from "../reviewAddress.ts"
import { dashboardClient } from "./dashboardPublisher.ts"

const id = z.string().regex(/^[a-z0-9]{1,20}$/)
export const target = z.object({ organization: id, project: id, address: z.string().refine(isFarmAddress).nullable() })

export async function captureFarm(
  choice: string,
  configured: CaptureFarm | undefined,
  projectDir: string,
  dashboard: string | undefined
) {
  if (dashboard && new URL(dashboard).origin === MANAGED && choice !== "refracto") {
    throw new Error("Refracto’s managed cloud processes screenshots on its own workers.")
  }

  if (choice === "github") {
    return undefined
  }

  if (choice !== "refracto" && !isFarmAddress(choice)) {
    throw new Error("Set capture-on to github, refracto or an HTTPS farm address.")
  }

  if (!dashboard) {
    if (choice === "refracto" && configured) {
      return configured
    }

    throw new Error("Set dashboard to the project address to use a capture farm.")
  }

  const folder = path.relative(process.env.GITHUB_WORKSPACE ?? process.cwd(), projectDir).replaceAll("\\", "/")
  const response = await dashboardClient(dashboard, folder).get("capture-config")

  const { address, organization, project } = target.parse(await response.json())
  const farm = choice === "refracto" ? address : choice

  if (!farm) {
    throw new Error("Configure the dashboard’s capture farm or choose github.")
  }

  return farmAt({ address: farm, organization, project })
}

/** Empty Action inputs leave the checked-in project settings in effect. */
export function captureAddress(config: { projectId?: string | undefined; dashboard?: string | undefined }) {
  const id = process.env.REFRACTO_PROJECT_ID || config.projectId
  const base = (process.env.REFRACTO_DASHBOARD || config.dashboard)?.replace(/\/$/, "")

  return id ? projectAddress(id, base || MANAGED) : base
}

export function captureReader(address: string, projectDir: string) {
  const folder = path.relative(process.env.GITHUB_WORKSPACE ?? process.cwd(), projectDir).replaceAll("\\", "/")
  const { baselines, readImage } = dashboardClient(address, folder)

  return { baselines, readImage }
}

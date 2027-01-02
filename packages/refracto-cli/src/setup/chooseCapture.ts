import path from "node:path"
import { CommandError } from "@better-apps/refracto/commandError"
import {
  dashboardAddress,
  findProjectId,
  isProjectId,
  MANAGED,
  projectAddress
} from "@better-apps/refracto/reviewAddress"
import { isCancel } from "@clack/prompts"
import { findProject } from "../project/findProject.ts"
import { systemKeys } from "../signIn/keyStore.ts"
import { readSignIn } from "../signIn/savedSignIn.ts"
import { askAddress } from "../terminal/askAddress.ts"
import type { CaptureSettings } from "./planSetup.ts"
import { pickCapture, pickHosting } from "./prompts.ts"
import { readCaptureOn } from "./readCaptureOn.ts"

export interface CaptureFlags {
  projectId?: string | undefined
  captureOn?: string | undefined
  dashboard?: string | undefined
}

const LOOKUP_MS = 15_000

export async function chooseCapture(
  { captureOn, dashboard, projectId }: CaptureFlags,
  root: string,
  folder: string,
  interactive: boolean,
  azure = false
): Promise<CaptureSettings | null> {
  if (interactive && dashboard === undefined && captureOn === undefined && projectId === undefined) {
    const hosting = await pickHosting()

    if (isCancel(hosting)) {
      return null
    }

    if (hosting === "self") {
      const value = await askAddress(
        "Dashboard URL",
        (url) => Boolean(dashboardAddress(url)) && new URL(url).origin !== MANAGED,
        "Enter your own HTTPS dashboard address."
      )

      if (!value) {
        return null
      }

      dashboard = value
    }
  }

  const address = dashboardAddress(dashboard ?? MANAGED)

  if (!address) {
    throw new CommandError("Enter a valid HTTPS dashboard URL.", { code: "invalidOption" })
  }

  const origin = new URL(address).origin
  const managed = origin === MANAGED
  const supplied = findProjectId(address)

  if (projectId !== undefined && (!isProjectId(projectId) || (supplied && supplied !== projectId))) {
    throw new CommandError("Use the project ID shown in the dashboard. Check that it matches the URL.", {
      code: "invalidOption"
    })
  }

  if (!managed && captureOn === undefined && interactive) {
    const selection = await pickCapture({}, azure)

    if (isCancel(selection)) {
      return null
    }

    captureOn = selection
  }

  const choice = azure && captureOn === "azure" ? "azure" : (readCaptureOn(captureOn ?? null).captureOn ?? "refracto")

  if (managed && choice !== "refracto") {
    throw new CommandError(
      "Refracto’s managed cloud runs screenshots on its own workers. For self-hosting, pass --dashboard.",
      { code: "invalidOption" }
    )
  }

  const id = projectId ?? supplied ?? (await resolveProject(origin, root, folder, interactive, azure))

  if (!id) {
    return null
  }

  return { projectId: id, captureOn: choice, dashboardUrl: projectAddress(id, origin) }
}

async function resolveProject(origin: string, root: string, folder: string, interactive: boolean, azure: boolean) {
  let signIn = await readSignIn(systemKeys)

  if (!azure && !signIn && interactive && origin === MANAGED) {
    const { login } = await import("../signIn/login.ts")
    await login({})
    signIn = await readSignIn(systemKeys)
  }

  if (!azure && signIn?.address === origin) {
    const project = await findProject(signIn, path.join(root, folder), LOOKUP_MS)

    if (project && (project.folder ?? "") === folder && isProjectId(project.id)) {
      return project.id
    }
  }

  if (!interactive) {
    throw new CommandError("Pass --project-id with the ID shown in your dashboard.", { code: "projectNeeded" })
  }

  return askAddress(
    folder ? `Project ID for ${folder}` : "Project ID",
    isProjectId,
    "Enter up to 20 lowercase letters or digits."
  )
}

export function describeCapture({ captureOn, dashboardUrl }: CaptureSettings) {
  if (captureOn === "azure") {
    return "Azure Pipelines will capture screenshots for " + dashboardUrl + "."
  }

  const workers = captureOn === "github" ? "GitHub Actions" : "Your worker farm"
  const place = new URL(dashboardUrl).origin === MANAGED ? "Refracto’s managed cloud" : workers
  const project = ` for ${dashboardUrl}`

  return `${place} will take and compare screenshots${project}.`
}

import path from "node:path"
import { CommandError } from "@better-apps/refracto/commandError"
import { MANAGED, projectAddress, projectApi } from "@better-apps/refracto/reviewAddress"
import { z } from "zod"
import { openProject } from "./openProject.ts"
import { print, printJson } from "./output.ts"
import { needSignIn } from "./project/openAccount.ts"
import { tokenMessage } from "./screens/token.ts"
import { configuredStorybooks } from "./setup/planSetup.ts"
import { showProgress } from "./showProgress.ts"
import { checkAccess } from "./signIn/account.ts"
import { askAs } from "./signIn/askAs.ts"
import { systemKeys } from "./signIn/keyStore.ts"

interface Flags {
  projectId?: string | undefined
  dashboard?: string | undefined
  json?: boolean | undefined
}

async function location(flags: Flags) {
  const project = await openProject()
  const config = await project.loadConfig(process.cwd())
  const id = flags.projectId ?? config.projectId

  if (!id) {
    throw new CommandError("Choose a project with --project-id or run refracto init.", {
      code: "projectNeeded",
      next: "refracto init"
    })
  }

  const origin = flags.dashboard ?? (process.env.REFRACTO_DASHBOARD || config.dashboard || MANAGED)
  const address = projectAddress(id, origin)

  return { address, config, project }
}

async function signed(address: string, action: string, method: "POST" | "DELETE") {
  const user = await needSignIn(systemKeys)
  const url = new URL(address)

  if (user.address !== url.origin) {
    throw new CommandError("Sign in to this project’s dashboard first.", {
      code: "signInNeeded",
      next: `refracto login --address ${url.origin}`
    })
  }

  const response = await askAs(user, `/api${url.pathname}/${action}`, { method })
  await checkAccess(user, response)

  return response.json()
}

export async function manageToken(flags: Flags & { revoke?: boolean | undefined }) {
  const { address } = await location(flags)

  const { token } = z
    .object({ token: z.string() })
    .parse(await signed(address, "upload-token", flags.revoke ? "DELETE" : "POST"))

  if (flags.json) {
    printJson(flags.revoke ? { revoked: true } : { token })
  } else {
    print(tokenMessage(token))
  }
}

export async function beginUpload(address: string, allowedOrigin: string, token = process.env.REFRACTO_PROJECT_TOKEN) {
  const schema = z.object({ key: z.string().regex(/^rfp_[a-f0-9]{64}$/) })

  if (!token) {
    return schema.parse(await signed(address, "storybook/sessions", "POST"))
  }

  if (new URL(address).origin !== allowedOrigin.replace(/\/$/, "")) {
    throw new CommandError("For a self-hosted upload token, set REFRACTO_DASHBOARD to the dashboard’s HTTPS origin.", {
      code: "invalidOption"
    })
  }

  const response = await fetch(projectApi(address) + "/storybook/sessions", {
    method: "POST",
    headers: { authorization: "Bearer " + token },
    redirect: "error"
  })

  if (!response.ok) {
    throw new CommandError(`Upload unavailable (HTTP ${response.status}). Check your project token.`, {
      code: "notAllowed"
    })
  }

  return schema.parse(await response.json())
}

export async function upload(flags: Flags & { storybookDir?: string | undefined }) {
  const root = process.cwd()
  const folders = await configuredStorybooks(root)

  if (folders.length > 1 && (flags.storybookDir || flags.projectId || process.env.REFRACTO_PROJECT_TOKEN)) {
    throw new CommandError("Choose one package with --cwd when supplying a Storybook, project ID or project token.", {
      code: "invalidOption"
    })
  }

  const site = flags.storybookDir && path.resolve(flags.storybookDir)
  const results = []

  try {
    for (const folder of folders.length ? folders : ["."]) {
      process.chdir(path.resolve(root, folder))
      const { address, config, project } = await location(flags)
      const { key } = await beginUpload(address, flags.dashboard ?? (process.env.REFRACTO_DASHBOARD || MANAGED))
      const result = await project.publishStorybook(address, key, site, showProgress(), config.buildScript)
      results.push(result)

      if (!flags.json) {
        print(`Published Storybook at ${result.url}`)
      }
    }
  } finally {
    process.chdir(root)
  }

  if (flags.json) {
    printJson(results.length === 1 ? results[0] : results)
  }

  return 0
}

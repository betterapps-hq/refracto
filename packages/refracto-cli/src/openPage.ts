import { CommandError } from "@better-apps/refracto/commandError"
import { projectAddress, storybookAddress, runAddress, storyAddress } from "@better-apps/refracto/reviewAddress"
import { z } from "zod"
import { findByName } from "./decide.ts"
import { openAddress } from "./openExternally.ts"
import { loadProjectConfig } from "./openProject.ts"
import { isOtherRun, repeatRun, type OtherRunFlags } from "./otherRun.ts"
import { findTextStream, print, printJson } from "./output.ts"
import { missingRun, readProjectOfRun } from "./project/findRun.ts"
import { findNamedRun, loadDashboardRun } from "./project/loadDashboardRun.ts"
import { openDashboard, type DashboardProject } from "./project/openDashboard.ts"
import { systemKeys } from "./signIn/keyStore.ts"
import { hasStoryPage } from "./storyPage.ts"
import { readTerminal } from "./terminal/readTerminal.ts"
import { whileAsking } from "./whileAsking.ts"

/** Only what this command needs. */
const runSchema = z.object({
  storybook: z.discriminatedUnion("state", [
    z.object({ state: z.literal("ready"), url: z.string() }),
    z.object({ state: z.enum(["missing", "replaced", "uploading"]) })
  ])
})

type RunStorybook = z.infer<typeof runSchema>["storybook"]

export interface OpenFlags extends OtherRunFlags {
  story?: string | undefined
  /** Opens the Storybook of the run instead of its review. */
  storybook?: boolean | undefined
  browser?: boolean | undefined
  json?: boolean | undefined
}

/** What tests replace. */
const PARTS = { keys: systemKeys, openBrowser: openAddress }

/** Opens the project, its Storybook or a specific CI review. */
export async function openPage(flags: OpenFlags, { keys, openBrowser }: typeof PARTS = PARTS): Promise<void> {
  const { project, run, storybook = false, browser = true, json = false } = flags
  let url: string

  if (!isOtherRun(flags) && !flags.story) {
    const config = await loadProjectConfig()

    const address = config.projectId
      ? projectAddress(config.projectId, config.dashboard)
      : (await openDashboard(undefined, keys)).address

    url = storybook ? storybookAddress(address, "production") : address
  } else {
    const output = findTextStream()
    const dashboard = await openDashboard(project ?? (run && readProjectOfRun(run)), keys)
    url =
      storybook && !run && !flags.story
        ? storybookAddress(dashboard.address, "production")
        : await whileAsking("Getting the run", await readTerminal(output), output, findInDashboard(dashboard, flags))
  }

  print(browser ? `Opening ${url}` : url)

  if (json) {
    printJson({ url })
  }

  if (browser) {
    openBrowser(url, () => print("No browser opened. Open the address yourself."))
  }
}

async function findInDashboard(dashboard: DashboardProject, flags: OpenFlags): Promise<string> {
  const { run: name, story, storybook = false } = flags

  if (story === undefined) {
    const id = await findNamedRun(dashboard, name)
    const saved = await askStorybook(dashboard, id, name)

    return storybook ? storybookPage(saved, dashboard.address) : runAddress(dashboard.address, id)
  }

  const { run } = await loadDashboardRun(dashboard, name)
  const options = repeatRun(run.id, flags)
  const [found] = findByName(run.results, [story], { run: "This run", options })

  if (storybook) {
    return storybookPage(await askStorybook(dashboard, run.id, name), dashboard.address, found!.storyId)
  }

  if (!hasStoryPage(run, found!.storyId)) {
    throw new CommandError("Nothing changed in this story, so its run has no page for it.", {
      code: "invalidOption",
      next: `refracto show ${story}${options}`
    })
  }

  return storyAddress(runAddress(dashboard.address, run.id), found!.storyId)
}

/** Also says whether there is such a run. */
async function askStorybook({ ask, read }: DashboardProject, id: string, name = id): Promise<RunStorybook> {
  const response = await ask(`runs/${encodeURIComponent(id)}`)

  if (!response) {
    throw missingRun(name)
  }

  const { storybook } = await read(response, runSchema)

  return storybook
}

/** Serves the review app, or the saved Storybook, from this computer until the person stops it. */
/** Where the Storybook opens, with one of its stories. */
function storybookPage(storybook: RunStorybook, base: string, storyId?: string): string {
  switch (storybook.state) {
    case "ready": {
      const folder = new URL(`${storybook.url.replace(/\/$/, "")}/`, base).href

      return storyId === undefined ? folder : `${folder}?path=/story/${encodeURIComponent(storyId)}`
    }

    case "uploading":
      throw new CommandError("The Storybook of this run isn't ready yet. Try again in a few minutes.", {
        code: "runNotFinished"
      })
    case "replaced":
      throw new CommandError("A newer run has replaced the Storybook of this run.", { code: "noRun" })
    case "missing":
      throw new CommandError("This run has no Storybook that you can open.", { code: "noRun" })
  }
}

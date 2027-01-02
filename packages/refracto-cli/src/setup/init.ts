import path from "node:path"
import { writeFileSafely } from "@better-apps/refracto/adapters/files"
import { CommandError } from "@better-apps/refracto/commandError"
import { runCommand } from "@better-apps/refracto/project/processes"
import { MANAGED } from "@better-apps/refracto/reviewAddress"
import { isCancel } from "@clack/prompts"
import { findTextStream, print, printJson } from "../output.ts"
import { drawSetup, type SetupPart, type SetupView } from "../screens/drawSetup.ts"
import { STOPPED_EXIT_CODE } from "../stoppedExitCode.ts"
import { openLines, sized } from "../terminal/askForKey.ts"
import { readTerminal } from "../terminal/readTerminal.ts"
import type { Terminal } from "../terminal/terminal.ts"
import { chooseCapture, describeCapture, type CaptureFlags } from "./chooseCapture.ts"
import {
  chooseNear,
  findRepository,
  findStorybooks,
  PUBLISH_PATH,
  packageChoices,
  planSetup,
  publisherFile,
  type CaptureSettings,
  type SetupFile,
  type SetupPlan
} from "./planSetup.ts"
import { confirmSetup, pickStorybooks } from "./prompts.ts"

const FRAME_MS = 100

/** The last lines of what a package manager says have the reason why it failed. */
const REASON_LINES = 6

/** How many Storybooks a message names. */
const NAMED_FOLDERS = 10

/** Runs a program of the project the way that people type it. */
const RUNNERS = { bun: "bunx", npm: "npx", pnpm: "pnpm exec", yarn: "yarn" }

export interface InitFlags extends CaptureFlags {
  json?: boolean
  yes?: boolean
}

/** Adds Refracto to a repository, after someone has seen what it adds. Returns the exit code. */
export async function init({ json = false, yes = false, ...flags }: InitFlags): Promise<number> {
  const root = await findRepository(process.cwd())
  const here = toFolder(path.relative(root, process.cwd()))
  const storybooks = chooseNear(await findStorybooks(root), here)
  const canAsk = !json && !yes && process.stdin.isTTY && process.stdout.isTTY
  const terminal = await readTerminal(findTextStream())

  if (storybooks.length === 0) {
    throw new CommandError(
      "There is no Storybook in this repository. Refracto takes a picture of each of its stories.",
      {
        code: "storybookNeeded",
        next: "npx storybook@latest init",
        nextReason: "Add Storybook first"
      }
    )
  }

  if (storybooks.length > 1 && !canAsk) {
    throw new CommandError(`This repository has several Storybooks. Name one with --cwd: ${listSome(storybooks)}.`, {
      code: "folderNeeded",
      next: `refracto init --yes --cwd ${toFolder(path.relative(process.cwd(), path.join(root, storybooks[0]!))) || "."}`
    })
  }

  const selection = storybooks.length === 1 ? storybooks : await pickStorybooks(await packageChoices(root, storybooks))

  if (isCancel(selection) || !selection.length) {
    return STOPPED_EXIT_CODE
  }

  const folders = selection.map((folder) => (folder === "." ? "" : folder))
  const multiple = folders.length > 1
  const plans = await Promise.all(folders.map((folder) => planSetup(root, folder, multiple)))
  const plan = plans[0]!
  const { folder } = plan
  const isThere = plans.every((item) => listParts(item).every(({ state }) => state === "there"))

  if (multiple && (flags.projectId || flags.dashboard?.includes("/projects/"))) {
    throw new CommandError("Each Storybook needs its own project ID. Use --cwd to link just one package.", {
      code: "invalidOption"
    })
  }

  if (!isThere && !yes && !canAsk) {
    throw new CommandError("Without a terminal, nobody can agree to what this adds. Say so with --yes.", {
      code: "terminalNeeded",
      next: "refracto init --yes"
    })
  }

  const files = plans.map((item) => item.config)
  const projects = new Map<string, CaptureSettings>()
  const notes: string[] = []
  let workflow: string | undefined
  let publisher = plan.publisher
  let settings = flags

  for (const item of plans) {
    if (!item.workflow.write && item.config.content === null) {
      continue
    }

    const capture = await chooseCapture(settings, root, item.folder, canAsk, item.azure)

    if (!capture) {
      return STOPPED_EXIT_CODE
    }

    if ([...projects.values()].some((known) => known.dashboardUrl === capture.dashboardUrl)) {
      throw new CommandError("Choose a different project ID for each Storybook.", { code: "invalidOption" })
    }

    projects.set(item.folder, capture)
    const origin = new URL(capture.dashboardUrl).origin
    settings = { dashboard: origin, captureOn: capture.captureOn }
    const dashboard = origin === MANAGED ? "" : `,\n  dashboard: ${JSON.stringify(origin)}`

    if (item.config.content !== null) {
      item.config.content = `export default {\n  projectId: ${JSON.stringify(capture.projectId)}${dashboard}\n}\n`
    } else {
      notes.push(
        `Add projectId: "${capture.projectId}"${dashboard.replace(",\n  ", " and ")} to ${item.config.path}. Your existing settings are unchanged.`
      )
    }

    if (item.azure) {
      files.push({ path: item.workflow.path, content: item.workflow.write?.(capture) ?? null })
    } else {
      workflow = item.workflow.write?.(capture, workflow) ?? workflow
      publisher = publisherFile({ ...item, publisher }, capture).content ?? publisher
    }
  }

  const capture = projects.get(folder) ?? null
  const parts = listParts(plan).slice(0, 1)

  const install = [
    ...new Map(plans.filter((item) => item.packages.length).map((item) => [item.installAt, item])).values()
  ]

  const shared = { path: plan.workflow.path, content: workflow ?? null }
  const publish = { path: PUBLISH_PATH, content: publisher === plan.publisher ? null : publisher }

  if (!plan.azure) {
    files.push(shared, publish)
  }

  if (install.length) {
    parts[0] = listParts(install[0]!)[0]!
  }

  const labels = new Map([
    [shared, "Workflow"],
    [publish, "Publisher"]
  ])

  for (const file of files) {
    parts.push({
      label: labels.get(file) ?? (file.path.endsWith(".yml") ? "Pipeline" : "Settings"),
      values: [file.path],
      state: file.content === null ? "there" : "planned"
    })
  }

  if (plan.azure) {
    notes.push(
      "Commit the pipeline and choose it in Azure Pipelines. Open Project settings → Refracto to connect visual review."
    )
  }

  const next = multiple
    ? [{ command: "npx refracto", reason: "Publish all configured Storybooks" }]
    : listNext(plan, here)

  const view: SetupView = {
    name: multiple || !folder ? path.basename(root) : folder,
    step: isThere ? "done" : "ask",
    parts,
    ...(projects.size && {
      capture: [...projects]
        .map(([name, target]) => (multiple ? `${name || "."}  ` : "") + describeCapture(target))
        .join("\n")
    }),
    note: notes.join("\n") || null,
    next: plan.azure ? [] : next,
    tick: 0
  }

  if (!isThere && !yes) {
    print(drawSetup(view, sized(terminal)).join("\n"))

    if ((await confirmSetup()) !== true) {
      return STOPPED_EXIT_CODE
    }
  }

  if (!isThere) {
    await add(root, install, files, view, terminal)
  }

  if (json) {
    printJson({
      folder: folder || ".",
      ...(capture && { projectId: capture.projectId, captureOn: capture.captureOn, dashboard: capture.dashboardUrl }),
      added: {
        packages: plan.packages,
        files: files.flatMap(({ path: file, content }) => (content === null ? [] : [file]))
      },
      note: view.note,
      next: view.next.map(({ command }) => command)
    })
  } else {
    print(drawSetup({ ...view, step: "done", parts: parts.map(finish) }, sized(terminal)).join("\n"))
  }

  return 0
}

function listParts({ packages, config, workflow }: SetupPlan): SetupPart[] {
  const file = (label: string, value: string, exists: boolean): SetupPart => ({
    label,
    values: [value],
    state: exists ? "there" : "planned"
  })

  return [
    {
      label: "Packages",
      values: packages.length > 0 ? packages : ["@better-apps/refracto-cli"],
      state: packages.length > 0 ? "planned" : "there"
    },
    file("Settings", config.path, config.content === null),
    file("Workflow", workflow.path, workflow.write === null)
  ]
}

const finish = (part: SetupPart): SetupPart => (part.state === "there" ? part : { ...part, state: "added" })

function listNext({ folder, manager }: SetupPlan, here: string): SetupView["next"] {
  const run = RUNNERS[manager.name]
  const way = path.posix.relative(here, folder)

  return [
    ...(way === "" ? [] : [{ command: `cd ${way.includes(" ") ? `"${way}"` : way}`, reason: "Go to the project" }]),
    { command: `${run} refracto`, reason: "Publish Storybook" }
  ]
}

/** Adds the packages first, because that is what can fail. Then nothing else has changed. */
async function add(
  root: string,
  install: SetupPlan[],
  files: SetupFile[],
  view: SetupView,
  terminal: Terminal
): Promise<void> {
  const screen = showProgress({ ...view, step: "adding", parts: view.parts.map(start) }, terminal)

  try {
    for (const { packages, manager, isWorkspaceRoot, installAt } of install) {
      const { command, args } = manager.addPackages(packages, { isWorkspaceRoot })
      const { code, output } = await runCommand(command, args, installAt)

      if (code !== 0) {
        const reason = output.trim().split("\n").slice(-REASON_LINES).join("\n")

        throw new CommandError(`${manager.name} couldn't add the packages. Refracto added no files.\n${reason}`, {
          code: "installFailed"
        })
      }
    }

    for (const { path: file, content } of files) {
      if (content !== null) {
        await writeFileSafely(path.join(root, file), content)
      }
    }
  } finally {
    screen.stop()
  }
}

const start = (part: SetupPart): SetupPart =>
  part.state === "planned" && part.label === "Packages" ? { ...part, state: "adding" } : part

function showProgress(view: SetupView, terminal: Terminal) {
  if (!terminal.isInteractive) {
    return { stop: () => undefined }
  }

  const started = Date.now()
  const live = openLines(terminal)

  const draw = () =>
    live.update((now) => drawSetup({ ...view, tick: Math.floor((Date.now() - started) / FRAME_MS) }, now))

  const frames = setInterval(draw, FRAME_MS)
  draw()

  return {
    stop() {
      clearInterval(frames)
      live.clear()
    }
  }
}

/** Names the first folders, and says how many others there are. */
function listSome(folders: readonly string[]): string {
  const named = folders.slice(0, NAMED_FOLDERS).map((folder) => folder || ".")
  const more = folders.length - named.length

  return [...named, ...(more > 0 ? [`and ${more} more`] : [])].join(", ")
}

/** Git and the workflow have forward slashes on every system. */
const toFolder = (relative: string) => relative.split(path.sep).join("/")

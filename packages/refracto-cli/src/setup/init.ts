import path from "node:path"
import { writeFileSafely } from "@better-apps/refracto/adapters/files"
import { CommandError } from "@better-apps/refracto/commandError"
import { runCommand } from "@better-apps/refracto/project/processes"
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
  planSetup,
  type CaptureSettings,
  type SetupFile,
  type SetupPlan
} from "./planSetup.ts"
import { confirmSetup, pickStorybook } from "./prompts.ts"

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

  const folder = storybooks.length === 1 ? storybooks[0]! : await pickStorybook(storybooks)

  if (isCancel(folder)) {
    return STOPPED_EXIT_CODE
  }

  const plan = await planSetup(root, folder)
  const parts = listParts(plan)
  const isThere = parts.every(({ state }) => state === "there")

  if (!isThere && !yes && !canAsk) {
    throw new CommandError("Without a terminal, nobody can agree to what this adds. Say so with --yes.", {
      code: "terminalNeeded",
      next: "refracto init --yes"
    })
  }

  const files = [plan.config]
  let capture: CaptureSettings | null = null

  if (plan.workflow.write) {
    capture = await chooseCapture(flags, root, folder, canAsk)

    if (!capture) {
      return STOPPED_EXIT_CODE
    }

    files.push({ path: plan.workflow.path, content: plan.workflow.write(capture) })
  }

  const view: SetupView = {
    name: folder === "" ? path.basename(root) : folder,
    step: isThere ? "done" : "ask",
    parts,
    ...(capture && { capture: describeCapture(capture) }),
    note: plan.wrongPlaywright
      ? `Refracto needs Playwright 1.62, and this project has ${plan.wrongPlaywright}. Change it before the first run.`
      : null,
    next: listNext(plan, here),
    tick: 0
  }

  if (!isThere && !yes) {
    print(drawSetup(view, sized(terminal)).join("\n"))

    if ((await confirmSetup()) !== true) {
      return STOPPED_EXIT_CODE
    }
  }

  if (!isThere) {
    await add(plan, files, view, terminal)
  }

  if (json) {
    printJson({
      folder: folder || ".",
      ...(capture && { captureOn: capture.captureOn, dashboard: capture.dashboardUrl }),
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
      values: packages.length > 0 ? packages : ["@better-apps/refracto"],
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
    { command: `${run} refracto run`, reason: "Take the first pictures" },
    { command: `${run} refracto open`, reason: "Look at them and approve them" }
  ]
}

/** Adds the packages first, because that is what can fail. Then nothing else has changed. */
async function add(plan: SetupPlan, files: SetupFile[], view: SetupView, terminal: Terminal): Promise<void> {
  const { folder, isWorkspaceRoot, manager, packages, root } = plan
  const screen = showProgress({ ...view, step: "adding", parts: view.parts.map(start) }, terminal)

  try {
    if (packages.length > 0) {
      const { command, args } = manager.addPackages(packages, { isWorkspaceRoot })
      const { code, output } = await runCommand(command, args, path.join(root, folder))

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

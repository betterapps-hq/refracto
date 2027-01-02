import { readdir, readFile } from "node:fs/promises"
import path from "node:path"
import { fileExists } from "@better-apps/refracto/adapters/files"
import { CommandError } from "@better-apps/refracto/commandError"
import { findLockfile, findPackageManager, type PackageManager } from "@better-apps/refracto/project/packageManager"
import { runCommand } from "@better-apps/refracto/project/processes"
import { hasJobFor, listJobIds } from "@better-apps/refracto/review/findJob"
import { isTemplate } from "@better-apps/refracto/review/isTemplate"
import { readPackageName } from "@better-apps/refracto/review/readPackageName"
import { WORKFLOW_PATH } from "@better-apps/refracto/review/workflowPath"
import { joinLines, nameJob, quote, writeWorkflow } from "@better-apps/refracto/review/writeWorkflow"
import { z } from "zod"
import { azurePipeline, azureRepository } from "./azure.ts"

export const PUBLISH_PATH = ".github/workflows/refracto-publish.yml"
const CLI = "@better-apps/refracto-cli"

const CONFIG_FILES = ["refracto.config.ts", "refracto.config.mts", "refracto.config.js", "refracto.config.mjs"]

const packageSchema = z.object({
  type: z.string().optional(),
  packageManager: z.string().optional(),
  workspaces: z.unknown().optional(),
  dependencies: z.record(z.string(), z.string()).default({}),
  devDependencies: z.record(z.string(), z.string()).default({})
})

type PackageFile = z.output<typeof packageSchema>

/** A file to write. `path` starts at the top of the repository, and always has forward slashes. */
export interface SetupFile {
  path: string
  /** Null when the repository has what it needs. */
  content: string | null
}

export interface CaptureSettings {
  projectId: string
  captureOn: string
  dashboardUrl: string
}

export interface SetupPlan {
  /** The top of the repository. */
  root: string
  /** The project's folder in it. Empty when it is the whole repository. */
  folder: string
  manager: PackageManager
  /** Which packages are missing. */
  packages: readonly string[]
  installAt: string
  isWorkspaceRoot: boolean
  config: SetupFile
  workflow: { path: string; write: ((capture: CaptureSettings, previous?: string) => string) | null }
  azure?: boolean
  publisher: string | null
}

/** Finds the top of the repository that a folder is in. */
export async function findRepository(folder: string): Promise<string> {
  const root = await readGit(folder, "rev-parse", "--show-toplevel")

  if (root === null) {
    throw new CommandError("Run setup from the Git repository that contains your Storybook.", {
      code: "repositoryNeeded",
      next: "git init",
      nextReason: "Start a repository here"
    })
  }

  return path.resolve(root)
}

/** Lists the folders that have a Storybook, except for templates and what Git ignores. */
export async function findStorybooks(root: string): Promise<string[]> {
  const files = await readGit(
    root,
    "-c",
    "core.quotePath=false",
    "ls-files",
    "--cached",
    "--others",
    "--exclude-standard",
    "--",
    ":(glob)**/.storybook/main.*"
  )

  const paths = (files ?? "").split("\n").filter(Boolean)

  // Git still lists a file that someone deleted, until they stage that.
  const exist = await Promise.all(paths.map((file) => fileExists(path.join(root, file))))
  const settings = paths.filter((_, index) => exist[index])
  const folders = [...new Set(settings.map((file) => file.replace(/\/?\.storybook\/main\.[^/]+$/, "")))].toSorted()

  const templates = await Promise.all(
    folders.map(async (folder) => {
      const [packageJson, fileNames] = await Promise.all([
        readText(path.join(root, folder, "package.json")),
        readdir(path.join(root, folder))
      ])

      return isTemplate(readPackageName(packageJson), fileNames)
    })
  )

  return folders.filter((_folder, index) => !templates[index])
}

/**
 * Picks the Storybooks that someone in this folder can mean. That is the one it belongs to, or else those below it, or else
 * all of them.
 */
export function chooseNear(storybooks: readonly string[], folder: string): readonly string[] {
  if (folder === "") {
    return storybooks
  }

  const own = storybooks
    .filter((storybook) => isInside(folder, storybook))
    .toSorted((first, second) => second.length - first.length)

  if (own[0] !== undefined) {
    return [own[0]]
  }

  const below = storybooks.filter((storybook) => isInside(storybook, folder))

  return below.length > 0 ? below : storybooks
}

const isInside = (folder: string, parent: string) =>
  parent === "" || folder === parent || folder.startsWith(`${parent}/`)

export async function packageChoices(root: string, folders: readonly string[]) {
  return Promise.all(
    folders.map(async (folder) => ({
      folder,
      name: readPackageName(await readText(path.join(root, folder, "package.json")))
    }))
  )
}

/** A bare publish at the repository root visits configured Storybooks, including a root Storybook. */
export async function configuredStorybooks(directory: string): Promise<string[]> {
  if (!(await fileExists(path.join(directory, ".git")))) {
    return []
  }

  const folders = await findStorybooks(directory)

  const configured = await Promise.all(
    folders.map(async (folder) => {
      const exists = await Promise.all(CONFIG_FILES.map((name) => fileExists(path.join(directory, folder, name))))

      return exists.some(Boolean) ? folder : null
    })
  )

  return configured.filter((folder) => folder !== null)
}

/** Finds out what a project has already, and what it needs. Changes nothing. */
export async function planSetup(root: string, folder: string, shared = false): Promise<SetupPlan> {
  const project = path.join(root, folder)

  const installFolder = await findInstallFolder(root, project)

  const azure = azureRepository((await readGit(root, "remote", "get-url", "origin")) ?? "")
  const workflowPath = azure ? path.posix.join(folder, "azure-pipelines-refracto.yml") : WORKFLOW_PATH

  const [own, top, manager, mainBranch, existing, configs] = await Promise.all([
    readPackage(project),
    readPackage(installFolder),
    findPackageManager(project),
    findMainBranch(root),
    readText(path.join(root, workflowPath)),
    Promise.all(CONFIG_FILES.map(async (name) => ((await fileExists(path.join(project, name))) ? name : null)))
  ])

  if (!own) {
    throw new CommandError(`There is no package.json next to the Storybook in ${folder || "this repository"}.`, {
      code: "projectNeeded"
    })
  }

  const atRoot = shared && installFolder === root && top !== null

  const installed = atRoot
    ? { ...top.dependencies, ...top.devDependencies }
    : { ...top?.dependencies, ...top?.devDependencies, ...own.dependencies, ...own.devDependencies }

  const config = configs.find((name) => name !== null)
  const hasModernYarn = manager.name === "yarn" && (await isModernYarn(installFolder, top))

  if (hasModernYarn && !(await hasNodeModules(installFolder))) {
    throw new CommandError(
      "This project uses Yarn without a node_modules folder, and Refracto needs one. Add `nodeLinker: node-modules` to .yarnrc.yml, and run `yarn install`.",
      { code: "nodeModulesNeeded" }
    )
  }

  const write: NonNullable<SetupPlan["workflow"]["write"]> = azure
    ? (capture) => azurePipeline(folder, manager.name, capture)
    : (capture, previous) =>
        joinLines(
          writeWorkflow({
            folder,
            mainBranch,
            dashboardUrl: capture.dashboardUrl,
            projectFromConfig: true,
            captureOn: capture.captureOn === "refracto" ? null : capture.captureOn,
            existing: previous ?? existing,
            ...describeInstall(manager, hasModernYarn)
          })
        )

  return {
    root,
    folder,
    manager,
    azure,
    packages: [CLI, ...(azure ? ["playwright"] : [])].filter((pkg) => !(pkg in installed)),
    installAt: atRoot ? root : project,
    isWorkspaceRoot:
      (atRoot || project === installFolder) && !hasModernYarn && (await isWorkspace(installFolder, top ?? own)),
    config: {
      path: path.posix.join(folder, config ?? (own.type === "commonjs" ? "refracto.config.mts" : "refracto.config.ts")),
      content: config === undefined ? "" : null
    },
    workflow: {
      path: workflowPath,
      write: existing !== null && (azure || hasJobFor(existing, folder)) ? null : write
    },
    publisher: await readText(path.join(root, PUBLISH_PATH))
  }
}

/** The workflow installs by itself with pnpm and npm. */
function describeInstall({ name }: PackageManager, hasModernYarn: boolean) {
  if (name === "bun") {
    return { install: "bun install --frozen-lockfile" }
  }

  if (name !== "yarn") {
    return {}
  }

  return hasModernYarn
    ? { install: "corepack enable && yarn install --immutable", beforeBuild: "corepack enable" }
    : { install: "yarn install --frozen-lockfile" }
}

/**
 * Returns the folder where the packages of a project are installed. The packages of a folder above that aren't there, so the
 * project can't count on them.
 */
async function findInstallFolder(root: string, project: string): Promise<string> {
  const lockfile = await findLockfile(project)

  if (lockfile && !path.relative(root, lockfile.folder).startsWith("..")) {
    return lockfile.folder
  }

  return (await readPackage(root))?.workspaces === undefined ? project : root
}

/** From version 2 on, Yarn has other options. */
async function isModernYarn(folder: string, top: PackageFile | null): Promise<boolean> {
  const [, version] = /^yarn@(\d+)/.exec(top?.packageManager ?? "") ?? []

  return version === undefined ? fileExists(path.join(folder, ".yarnrc.yml")) : Number(version) > 1
}

/** From version 2 on, Yarn only makes that folder for those who ask. */
async function hasNodeModules(folder: string): Promise<boolean> {
  const settings = await readText(path.join(folder, ".yarnrc.yml"))

  return /^nodeLinker:\s*["']?(?:node-modules|pnpm)\b/m.test(settings ?? "")
}

async function isWorkspace(folder: string, own: PackageFile): Promise<boolean> {
  return own.workspaces !== undefined || (await fileExists(path.join(folder, "pnpm-workspace.yaml")))
}

/** The branch that pull requests go into. */
async function findMainBranch(root: string): Promise<string> {
  const remote = await readGit(root, "symbolic-ref", "--short", "refs/remotes/origin/HEAD")

  if (remote) {
    return remote.replace(/^origin\//, "")
  }

  const branches = (await readGit(root, "show-ref", "--heads"))?.split("\n") ?? []
  const usual = ["main", "master"].find((name) => branches.some((line) => line.endsWith(` refs/heads/${name}`)))

  return usual ?? ((await readGit(root, "branch", "--show-current")) || "main")
}

async function readPackage(folder: string): Promise<PackageFile | null> {
  const content = await readText(path.join(folder, "package.json"))

  return content === null ? null : packageSchema.parse(JSON.parse(content))
}

const readText = (file: string) => readFile(file, "utf8").catch(() => null)

async function readGit(folder: string, ...args: string[]): Promise<string | null> {
  const { code, output } = await runCommand("git", args, folder)

  return code === 0 ? output.trim() : null
}

/** Only trusted code on the default branch can follow a capture and publish its results. */
export function publisherFile({ folder, publisher }: SetupPlan, { dashboardUrl }: CaptureSettings): SetupFile {
  if (publisher?.split(/\r?\n/).some((line) => line.trim() === `address: ${quote(dashboardUrl)}`)) {
    return { path: PUBLISH_PATH, content: null }
  }

  const header = `name: Refracto publish

on:
  workflow_run:
    workflows: [Refracto]
    types: [requested, completed]

jobs:`

  if (publisher !== null && !publisher.startsWith(header)) {
    throw new CommandError(
      `Check ${PUBLISH_PATH} before adding another project. Refracto left your custom workflow intact.`,
      { code: "invalidOption" }
    )
  }

  const job = nameJob(folder || "dashboard", listJobIds(publisher ?? ""))

  return {
    path: PUBLISH_PATH,
    content: `${publisher?.trimEnd() ?? header}
  ${job}:
    permissions:
      actions: read
      contents: read
      pull-requests: write
      statuses: write
      id-token: write
    uses: betterapps-hq/refracto-github-action/.github/workflows/dashboard.yml@v0
    with:
${folder ? `      folder: ${quote(folder)}\n` : ""}      address: ${quote(dashboardUrl)}
`
  }
}

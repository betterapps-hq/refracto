import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { runCommand } from "../src/project/processes.ts"
import { createAction } from "./createAction.ts"

const SOURCE = path.join(import.meta.dirname, "..", "..", "..")

/** What the public repository holds, and where each file comes from. GitHub only runs workflows from one folder. */
export const PUBLIC_FILES = {
  ".github/workflows/dashboard.yml": ".github/workflows/refracto-dashboard.yml",
  ".github/workflows/review.yml": ".github/workflows/refracto-review.yml",
  "README.md": "packages/refracto/action/README.md",
  LICENSE: "packages/refracto/LICENSE"
}

/** The GitHub CLI answers when git asks for a password. So the token is in no address, no file, and no error message. */
const CLONE_SETTINGS = [
  "credential.https://github.com.helper=!gh auth git-credential",
  "user.name=github-actions[bot]",
  "user.email=41898282+github-actions[bot]@users.noreply.github.com",
  "core.autocrlf=false"
]

export interface Publication {
  /** The address of the public repository. */
  remote: string
  version: string
  /** Prepares everything, and leaves out the push. */
  isTrial?: boolean
}

/**
 * Publishes the Action and workflows to the public repository that other projects call, and tags it. `v1.2.3` stays as it is forever, and
 * `v1` moves to the newest version. Returns false when the repository already has this version.
 */
export async function publishAction({ remote, version, isTrial = false }: Publication): Promise<boolean> {
  const directory = await mkdtemp(path.join(tmpdir(), "refracto-action-"))
  const git = (...args: string[]) => runGit(directory, args)

  try {
    await git("clone", ...CLONE_SETTINGS.flatMap((setting) => ["--config", setting]), remote, ".")

    if (await git("tag", "--list", `v${version}`)) {
      return false
    }

    // A file that was renamed or removed here has to go there too.
    await git("rm", "-r", "--quiet", "--ignore-unmatch", ".")
    await exportAction(directory)
    await git("add", "--all")
    await git("commit", "--allow-empty", "--message", `v${version}`)
    const major = `v${version.split(".")[0]}`
    await git("tag", `v${version}`)
    await git("tag", "--force", major)

    if (!isTrial) {
      await git("push", "--atomic", "origin", "HEAD:main", `refs/tags/v${version}`, `+refs/tags/${major}`)
    }

    return true
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
}

/** Materialize the public repository without Git credentials or an npm release. Never overwrite existing files. */
export async function exportAction(directory: string): Promise<void> {
  for (const [target, source] of Object.entries(PUBLIC_FILES)) {
    const file = path.join(directory, target)
    await mkdir(path.dirname(file), { recursive: true })
    await cp(path.join(SOURCE, source), file, { force: false, errorOnExist: true })
  }

  const review = await readFile(path.join(directory, ".github/workflows/review.yml"), "utf8")
  await writeFile(path.join(directory, "action.yml"), createAction(review), { flag: "wx" })
}

async function runGit(directory: string, args: readonly string[]): Promise<string> {
  const { code, output } = await runCommand("git", args, directory)

  if (code !== 0) {
    throw new Error(`\`git ${args[0]}\` failed.\n${output}`)
  }

  return output.trim()
}

if (import.meta.main) {
  const [repository, option] = process.argv.slice(2)

  if (repository === "--export" && option) {
    const target = path.resolve(option)
    await mkdir(target)
    await exportAction(target)
    process.stdout.write(`Wrote the Action and workflows to ${target}.\n`)
    process.exit(0)
  }

  if (!repository || repository.startsWith("-") || (option && option !== "--dry-run")) {
    console.error(
      "Usage: node packages/refracto/action/publishAction.ts <owner/name> [--dry-run] | --export <new-directory>"
    )
    process.exit(1)
  }

  const manifest = await readFile(path.join(SOURCE, "packages/refracto/package.json"), "utf8")
  const { version }: { version: string } = JSON.parse(manifest)
  const isTrial = option === "--dry-run"
  const isNew = await publishAction({ remote: `https://github.com/${repository}.git`, version, isTrial })
  const outcome = isTrial ? "would get" : "now has"
  process.stdout.write(`${repository} ${isNew ? outcome : "already has"} v${version}.\n`)
}

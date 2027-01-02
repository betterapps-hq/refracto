import { cp, mkdir, mkdtemp, readFile, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { afterAll, beforeAll, expect, it, vi } from "vite-plus/test"
import { parse } from "yaml"
import { initTestRepository } from "../src/fixtures/gitRepository.ts"
import { runCommand } from "../src/project/processes.ts"
import { exportAction, PUBLIC_FILES, publishAction } from "./publishAction.ts"

// Every step starts git, which takes seconds in total on a busy machine. So the tests share the first version, and run at
// the same time.
vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

let directory: string
let published: string
let isNew: boolean

beforeAll(async () => {
  directory = await mkdtemp(path.join(tmpdir(), "refracto-"))
  published = path.join(directory, "published")
  await mkdir(published)
  initTestRepository(published, { bare: true })
  isNew = await publishAction({ remote: published, version: "1.2.3" })
})

afterAll(() => rm(directory, { recursive: true, force: true, maxRetries: 5 }))

async function git(repository: string, ...args: string[]): Promise<string> {
  const { output } = await runCommand("git", args, repository)

  return output.trim()
}

it("fills an empty repository, and tags the version", async () => {
  expect(isNew).toBe(true)

  const files = await git(published, "ls-tree", "-r", "--name-only", "main")
  expect(files.split("\n").toSorted()).toEqual([...Object.keys(PUBLIC_FILES), "action.yml"].toSorted())
  expect(await git(published, "rev-parse", "v1.2.3", "v1")).toBe(await git(published, "rev-parse", "main", "main"))
})

it.concurrent("moves the tag of the major version, and leaves the exact one alone", async () => {
  const remote = path.join(directory, "newer")
  await cp(published, remote, { recursive: true })
  const first = await git(remote, "rev-parse", "v1.2.3")
  await publishAction({ remote, version: "1.3.0" })

  expect(await git(remote, "rev-parse", "v1.2.3")).toBe(first)
  expect(await git(remote, "rev-parse", "v1")).toBe(await git(remote, "rev-parse", "v1.3.0"))
  expect(await git(remote, "rev-parse", "v1")).not.toBe(first)
})

it.concurrent("changes nothing when the version is already there, or in a trial", async () => {
  const before = await git(published, "show-ref")

  const outcomes = await Promise.all([
    publishAction({ remote: published, version: "1.2.3" }),
    publishAction({ remote: published, version: "2.0.0", isTrial: true })
  ])

  expect(outcomes).toEqual([false, true])
  expect(await git(published, "show-ref")).toBe(before)
})

it.concurrent("refuses to move an existing major tag backwards", async () => {
  const remote = path.join(directory, "older")
  await cp(published, remote, { recursive: true })
  const before = await git(remote, "show-ref")

  await expect(publishAction({ remote, version: "1.1.0" })).rejects.toThrow("Refusing to move v1 back")
  expect(await git(remote, "show-ref")).toBe(before)
})

it.each(Object.entries(PUBLIC_FILES).filter(([file]) => /\/(review|dashboard)\.yml$/.test(file)))(
  "publishes %s without anything that only this repository has",
  async (_file, source) => {
    const content = await readFile(path.join(import.meta.dirname, "../../..", source), "utf8")
    const used = [...content.matchAll(/^\s*(?:- )?uses: (.+)$/gm)].map(([, action]) => action!)

    expect(used).not.toHaveLength(0)
    expect(used.filter((action) => !/^actions\/[\w-]+(\/[\w-]+)?@v\d+$/.test(action))).toEqual([])
  }
)

it("ships a single-job Action that uses the caller's checkout and the dashboard's artifact names", async () => {
  const manifest = await git(published, "show", "v1:action.yml")
  const action: unknown = parse(manifest)
  expect(action).toMatchObject({
    name: "Refracto Visual Testing",
    inputs: {
      "capture-on": { default: "refracto" },
      "storybook-dir": { default: "" },
      "storybook-artifact": { default: "" }
    },
    runs: {
      using: "composite",
      steps: expect.arrayContaining([
        expect.objectContaining({
          uses: "actions/download-artifact@v8",
          with: expect.objectContaining({ name: "${{ inputs.storybook-artifact }}" })
        }),
        expect.objectContaining({
          uses: "actions/upload-artifact@v7",
          with: expect.objectContaining({
            name: "refracto-storybook-${{ steps.project.outputs.id }}",
            "retention-days": "${{ steps.retention.outputs.artifactDays }}",
            path: "${{ steps.storybook.outputs.path }}"
          })
        }),
        expect.objectContaining({
          uses: "actions/upload-artifact@v7",
          with: expect.objectContaining({ name: "refracto-part-0-of-${{ steps.project.outputs.id }}" })
        }),
        expect.objectContaining({
          shell: "bash",
          run: expect.stringContaining('refracto ci capture --build-dir "$STORYBOOK_DIR" --part 1/1'),
          env: expect.objectContaining({
            REFRACTO_CAPTURE_ON: expect.stringContaining("inputs.capture-on"),
            REFRACTO_PROJECT_ID: "${{ inputs.project-id }}",
            REFRACTO_DASHBOARD: "${{ inputs.dashboard }}",
            STORYBOOK_DIR: "${{ steps.storybook.outputs.path }}"
          })
        }),
        expect.objectContaining({ id: "retention", run: expect.stringContaining("refracto ci retention --json") }),
        expect.objectContaining({ id: "compare", run: expect.stringContaining("refracto ci merge") })
      ])
    }
  })
  expect(manifest).not.toContain("actions/checkout@")
  expect(manifest).not.toContain("refracto ci parts")
  expect(manifest).not.toMatch(/\$\{\{[^}]*\bvars\./)
  const workflow: unknown = parse(await git(published, "show", "v1:.github/workflows/review.yml"))
  expect(workflow).toMatchObject({
    env: {
      REFRACTO_ARTIFACT_DAYS: "${{ vars.REFRACTO_ARTIFACT_DAYS }}",
      REFRACTO_VERIFIED_DAYS: "${{ vars.REFRACTO_VERIFIED_DAYS }}"
    }
  })
})

it("exports the same Action without a remote and refuses to overwrite it", async () => {
  const target = path.join(directory, "standalone")
  await exportAction(target)
  const manifest = await readFile(path.join(target, "action.yml"), "utf8")
  expect(manifest.trim()).toBe(await git(published, "show", "v1:action.yml"))
  await expect(exportAction(target)).rejects.toMatchObject({ code: "ERR_FS_CP_EEXIST" })
})

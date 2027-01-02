import { access, mkdir, readFile, rm, writeFile } from "node:fs/promises"
import path from "node:path"
import { initTestRepository } from "@better-apps/refracto/fixtures/gitRepository"
import { createTemporaryFolder } from "@better-apps/refracto/fixtures/temporaryFolder"
import type * as processes from "@better-apps/refracto/project/processes"
import { runCommand, runOrFail } from "@better-apps/refracto/project/processes"
import { WORKFLOW_PATH } from "@better-apps/refracto/review/workflowPath"
import { CANCEL_SYMBOL, confirm, multiselect, select, text } from "@clack/prompts"
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vite-plus/test"
import { prepareComputer } from "../fixtures/dashboard.ts"
import { otherTerminals } from "../fixtures/terminals.ts"
import { findProject } from "../project/findProject.ts"
import { login } from "../signIn/login.ts"
import { readSignIn } from "../signIn/savedSignIn.ts"
import { readSize, readTerminal } from "../terminal/readTerminal.ts"
import { init } from "./init.ts"

// Tests have no keyboard, no terminal, and nothing to install from. Git and the files are real.
vi.mock("../project/findProject.ts")

vi.mock("../signIn/login.ts")

vi.mock("../signIn/savedSignIn.ts", { spy: true })

vi.mock("@clack/prompts", { spy: true })

vi.mock("../terminal/readTerminal.ts", { spy: true })

vi.mock("@better-apps/refracto/project/processes", { spy: true })

const { runCommand: run } = await vi.importActual<typeof processes>("@better-apps/refracto/project/processes")

// Git starts several times in each test, which is slow on a busy computer with Windows.
vi.setConfig({ testTimeout: 20_000 })

const PACKAGES = ["@better-apps/refracto-cli"]
const self = { dashboard: "https://review.example.com", projectId: "shop", captureOn: "github" }

let installed: { command: string; folder: string }[] = []
let installResult = { code: 0, output: "" }

beforeEach(() => {
  vi.mocked(readSignIn).mockResolvedValue(null)
  vi.mocked(login).mockClear()
  installed = []
  installResult = { code: 0, output: "" }
  vi.mocked(readTerminal).mockResolvedValue({ ...otherTerminals.noColor, isInteractive: false })
  vi.mocked(readSize).mockReturnValue(otherTerminals.noColor)

  vi.mocked(runCommand).mockImplementation(async (command, args, folder) => {
    if (command === "git") {
      return run(command, args, folder)
    }

    installed.push({ command: [command, ...args].join(" "), folder })

    return installResult
  })
})

/** Creates a repository with these files, and starts in one of its folders. */
async function prepare(files: Record<string, string>, folder = "") {
  const computer = await prepareComputer()
  const root = await createTemporaryFolder()

  for (const [name, content] of Object.entries(files)) {
    await mkdir(path.dirname(path.join(root, name)), { recursive: true })
    await writeFile(path.join(root, name), content)
  }

  initTestRepository(root)
  const start = process.cwd()
  process.chdir(path.join(root, folder))
  onTestFinished(() => process.chdir(start))

  return { root, ...computer, read: (name: string) => readFile(path.join(root, name), "utf8") }
}

function interactive() {
  vi.mocked(readTerminal).mockResolvedValue(otherTerminals.noColor)
  const { stdin, stdout } = process
  const before = { stdin: stdin.isTTY, stdout: stdout.isTTY }
  stdin.isTTY = true
  stdout.isTTY = true
  onTestFinished(() => {
    stdin.isTTY = before.stdin
    stdout.isTTY = before.stdout
  })

  vi.mocked(multiselect).mockReset().mockResolvedValue(CANCEL_SYMBOL)
  vi.mocked(select).mockReset().mockResolvedValue(CANCEL_SYMBOL)
  vi.mocked(confirm).mockReset().mockResolvedValue(true)
}

const storybook = (folder: string) => ({
  [path.posix.join(folder, "package.json")]: "{}",
  [path.posix.join(folder, ".storybook/main.ts")]: "export default {}"
})

const shop = { ...storybook(""), "package-lock.json": "{}" }
const monorepo = { "package.json": "{}", "pnpm-lock.yaml": "", ...storybook("apps/web"), ...storybook("apps/admin") }

describe("where screenshots run", () => {
  const dashboard = "https://app.refracto.dev/projects/shop"

  it("chooses managed hosting without asking about workers and discovers the linked project", async () => {
    const { read, root } = await prepare(monorepo)
    const signIn = { address: "https://app.refracto.dev", token: "private", endsAt: "2099-01-01" }
    vi.mocked(readSignIn).mockResolvedValueOnce(null).mockResolvedValueOnce(signIn)
    vi.mocked(findProject).mockResolvedValueOnce({ name: "Shop", id: "shop", folder: "apps/web", organization: null })
    interactive()
    vi.mocked(multiselect).mockResolvedValueOnce(["apps/web"])
    vi.mocked(select).mockResolvedValueOnce("managed")
    expect(await init({})).toBe(0)
    expect(select).toHaveBeenCalledTimes(1)
    expect(select).toHaveBeenLastCalledWith(expect.objectContaining({ initialValue: "managed" }))
    expect(login).toHaveBeenCalledOnce()
    expect(findProject).toHaveBeenCalledWith(signIn, path.join(root, "apps/web"), expect.any(Number))
    const workflow = await read(WORKFLOW_PATH)
    expect(workflow).toContain("name: Refracto review")
    expect(workflow).toContain("betterapps-hq/refracto-github-action@v0")
    expect(workflow).toContain("folder: apps/web")
    expect(workflow).not.toMatch(/project-id:|capture-on:|dashboard:|private/)
    expect(await read("apps/web/refracto.config.ts")).toContain('projectId: "shop"')
    const publish = await read(".github/workflows/refracto-publish.yml")
    expect(publish).toContain("types: [requested, completed]")
    expect(publish).toContain("folder: apps/web")
    expect(publish).toContain("address: " + dashboard)
    expect(publish).not.toContain(signIn.token)
  })

  it.each(["github", "refracto"])("asks self-hosters about processing on %s", async (place) => {
    const { read } = await prepare(shop)
    interactive()
    vi.mocked(select).mockResolvedValueOnce("self").mockResolvedValueOnce(place)
    vi.mocked(text).mockResolvedValueOnce(self.dashboard).mockResolvedValueOnce("shop")
    expect(await init({})).toBe(0)
    const workflow = await read(WORKFLOW_PATH)
    expect(workflow).not.toMatch(/project-id:|dashboard:/)
    expect(workflow).toContain(place === "github" ? "review.yml@v0" : "refracto-github-action@v0")
    expect(workflow).toContain("id-token: write")
    expect(await read("refracto.config.ts")).toContain('dashboard: "https://review.example.com"')
  })
  it("supports an unattended managed install", async () => {
    const { readOutput, read } = await prepare(shop)
    expect(await init({ yes: true, json: true, projectId: "shop" })).toBe(0)
    expect((await read(WORKFLOW_PATH)).trimEnd().endsWith("- uses: betterapps-hq/refracto-github-action@v0")).toBe(true)
    expect(JSON.parse(readOutput())).toMatchObject({ projectId: "shop", dashboard, captureOn: "refracto" })
  })
  it("cancels before installation", async () => {
    await prepare(shop)
    interactive()
    vi.mocked(confirm).mockResolvedValueOnce(CANCEL_SYMBOL)
    expect(await init(self)).toBe(130)
    expect(select).not.toHaveBeenCalled()
    expect(installed).toEqual([])
  })

  it("requires a dashboard for unattended farm setup before installing anything", async () => {
    await prepare(shop)
    await expect(init({ yes: true })).rejects.toMatchObject({ code: "projectNeeded" })
    expect(installed).toEqual([])
  })

  it.each([
    { captureOn: "local" },
    { projectId: "shop", captureOn: "github" },
    { projectId: "other", dashboard },
    { projectId: "../other" },
    { captureOn: "http://farm.example" },
    { captureOn: "https://farm.example/path" },
    { dashboard: "https://name:secret@dashboard.example" },
    { dashboard: dashboard + "?token=secret" }
  ])("rejects invalid workflow settings %o", async (flags) => {
    await prepare(shop)
    await expect(init({ yes: true, ...flags })).rejects.toMatchObject({ code: "invalidOption" })
    expect(installed).toEqual([])
  })
})

describe("what it adds", () => {
  it("uses an explicit module extension in CommonJS projects", async () => {
    const { read } = await prepare({ ...shop, "package.json": '{"type":"commonjs"}' })
    await init({ yes: true, projectId: "shop" })
    expect(await read("refracto.config.mts")).toContain('projectId: "shop"')
  })

  it("adds the packages, the settings, and the workflow", async () => {
    const { root, read, readOutput } = await prepare(shop)

    expect(await init({ yes: true, ...self })).toBe(0)
    expect(installed).toEqual([{ command: `npm install --save-dev ${PACKAGES.join(" ")}`, folder: root }])
    expect(await read("refracto.config.ts")).toContain('projectId: "shop"')
    expect(await read(WORKFLOW_PATH)).toBe(`name: Refracto

on:
  pull_request:
  push:
    branches: [main]
  workflow_dispatch:

jobs:
  refracto:
    permissions:
      contents: read
      actions: read
      id-token: write
    uses: betterapps-hq/refracto-github-action/.github/workflows/review.yml@v0
    with:
      capture-on: github
`)
    expect(readOutput()).toContain("npx refracto")
  })

  it("adds nothing a second time, and changes nothing that is there", async () => {
    const files = {
      ...shop,
      "package.json": JSON.stringify({
        devDependencies: Object.fromEntries(PACKAGES.map((name) => [name, "catalog:"]))
      }),
      "refracto.config.mjs": "export default {}"
    }

    const { read } = await prepare(files)
    await init({ yes: true, ...self })
    const workflow = await read(WORKFLOW_PATH)
    const { readOutput } = await prepareComputer()

    expect(await init({})).toBe(0)
    expect(readOutput()).toContain("already")
    expect(await read(WORKFLOW_PATH)).toBe(workflow)
    expect(await read("refracto.config.mjs")).toBe("export default {}")
    expect(installed).toEqual([])
  })

  it("adds a job for a second Storybook to the workflow of the first", async () => {
    const { read, root } = await prepare(monorepo)

    process.chdir("apps/web")
    await init({ yes: true, ...self })
    process.chdir("../admin")
    await init({ yes: true, ...self, projectId: "admin" })
    const workflow = await read(WORKFLOW_PATH)

    expect(workflow).toContain("  web:\n")
    expect(workflow).toContain("  admin:\n")
    expect(workflow).toContain("folder: apps/admin")
    expect(workflow.match(/capture-on: github/g)).toHaveLength(2)
    expect(installed.map(({ folder }) => path.relative(root, folder))).toEqual([
      path.join("apps", "web"),
      path.join("apps", "admin")
    ])
  })

  it.each([
    [
      "the top of a pnpm workspace",
      { "pnpm-lock.yaml": "", "pnpm-workspace.yaml": "" },
      "pnpm add --save-dev --workspace-root @",
      null
    ],
    ["Yarn 1", { "yarn.lock": "" }, "yarn add --dev @", "install: yarn install --frozen-lockfile"],
    [
      "a later Yarn",
      { "yarn.lock": "", ".yarnrc.yml": "nodeLinker: node-modules" },
      "yarn add --dev @",
      "before-build: corepack enable"
    ],
    ["Bun", { "bun.lock": "" }, "bun add --dev @", "install: bun install --frozen-lockfile"]
  ])("uses the package manager of the project: %s", async (_name, files, command, line) => {
    const { read } = await prepare({ ...storybook(""), ...files })
    await init({ yes: true, ...self })

    expect(installed[0]?.command).toContain(command)
    // YAML has quotes around a value with spaces.
    expect((await read(WORKFLOW_PATH)).replaceAll('"', "")).toContain(line ?? "review.yml@v0")
  })

  it("adds no files when the packages can't be added", async () => {
    const { root } = await prepare(shop)
    installResult = { code: 1, output: "Fetching\nThe registry isn't answering" }

    await expect(init({ yes: true, ...self })).rejects.toMatchObject({
      code: "installFailed",
      message: expect.stringContaining("The registry isn't answering")
    })
    await expect(access(path.join(root, "refracto.config.ts"))).rejects.toThrow("ENOENT")
    await expect(access(path.join(root, WORKFLOW_PATH))).rejects.toThrow("ENOENT")
  })
})

describe("a project that installs its own packages", () => {
  const own = { ...storybook("docs"), "package-lock.json": "{}" }

  it("adds the packages that only the folder above has", async () => {
    const { root } = await prepare({
      ...own,
      "package.json": JSON.stringify({ devDependencies: { "@better-apps/refracto": "1.0.0" } }),
      "docs/package-lock.json": "{}"
    })

    await init({ yes: true, ...self })

    expect(installed).toEqual([
      { command: `npm install --save-dev ${PACKAGES.join(" ")}`, folder: path.join(root, "docs") }
    ])
  })

  it("uses the version of Yarn that it has", async () => {
    const { read } = await prepare({
      ...own,
      "docs/package.json": `{ "packageManager": "yarn@4.9.0" }`,
      "docs/yarn.lock": "",
      "docs/.yarnrc.yml": "nodeLinker: node-modules"
    })

    await init({ yes: true, ...self })

    expect(await read(WORKFLOW_PATH)).toContain("corepack enable && yarn install --immutable")
  })
})

describe("which Storybook", () => {
  it("leaves out one that was just deleted", async () => {
    const { root, read } = await prepare({ "package.json": "{}", ...storybook("old"), ...storybook("apps/web") })
    await runOrFail("git", ["add", "."], root)
    await rm(path.join(root, "old"), { recursive: true })

    await init({ yes: true, ...self })

    expect(await read("apps/web/refracto.config.ts")).toContain('projectId: "shop"')
  })

  it("takes the one that the folder belongs to", async () => {
    const { read, clearOutput } = await prepare({ ...monorepo, "apps/web/src/index.ts": "" }, "apps/web/src")
    clearOutput()
    await init({ yes: true, ...self })

    expect(await read("apps/web/refracto.config.ts")).toContain('projectId: "shop"')
  })

  it("asks when there are several, and then says how to get there", async () => {
    const { read, readOutput } = await prepare(monorepo)
    interactive()
    vi.mocked(multiselect).mockResolvedValueOnce(["apps/web"])
    vi.mocked(select).mockResolvedValueOnce("self").mockResolvedValueOnce("github")
    vi.mocked(text).mockResolvedValueOnce(self.dashboard).mockResolvedValueOnce("shop")

    expect(await init({})).toBe(0)
    expect(await read("apps/web/refracto.config.ts")).toContain('projectId: "shop"')
    expect(readOutput()).toContain("cd apps/web")
  })

  it("plans one pair of workflows for the chosen packages and installs the CLI once", async () => {
    const { read, root } = await prepare({ ...monorepo, ...storybook("docs") })
    interactive()
    vi.mocked(multiselect).mockResolvedValueOnce(["apps/web", "apps/admin"])
    vi.mocked(select).mockResolvedValueOnce("self").mockResolvedValueOnce("github")
    vi.mocked(text).mockResolvedValueOnce(self.dashboard).mockResolvedValueOnce("web").mockResolvedValueOnce("admin")
    expect(await init({})).toBe(0)
    expect(select).toHaveBeenCalledTimes(2)
    expect(confirm).toHaveBeenCalledTimes(1)
    expect(installed.map((item) => item.folder)).toEqual([root])
    const workflow = await read(WORKFLOW_PATH)
    const publisher = await read(".github/workflows/refracto-publish.yml")

    for (const id of ["web", "admin"]) {
      expect(await read(`apps/${id}/refracto.config.ts`)).toContain(`projectId: "${id}"`)
      expect(workflow).toContain(`folder: apps/${id}`)
      expect(publisher).toContain(`address: ${self.dashboard}/projects/${id}`)
    }

    expect(workflow).not.toContain("docs")
    await expect(read("docs/refracto.config.ts")).rejects.toThrow("ENOENT")
  })

  it("names them for a script, which can't choose", async () => {
    await prepare(monorepo)

    await expect(init({ yes: true, json: true })).rejects.toMatchObject({
      code: "folderNeeded",
      message: expect.stringContaining("apps/admin, apps/web"),
      next: "refracto init --yes --cwd apps/admin"
    })
  })

  it("leaves out templates, and what Git ignores", async () => {
    const { read } = await prepare({
      "package.json": "{}",
      ".gitignore": "vendor",
      ...storybook("apps/web"),
      ...storybook("vendor/library"),
      ...storybook("templates/app"),
      "templates/app/package.json": `{ "name": "__PACKAGE_NAME__" }`,
      ...storybook("templates/library"),
      "templates/library/package.json": `{ "name": "{{name}}", {{dependencies}} }`
    })

    await init({ yes: true, ...self })

    expect(await read("apps/web/refracto.config.ts")).toContain('projectId: "shop"')
  })
})

describe("when it can't go on", () => {
  it("needs the folder with the packages, which a later Yarn leaves out", async () => {
    await prepare({ ...storybook(""), "yarn.lock": "", ".yarnrc.yml": "nodeLinker: pnp" })

    await expect(init({ yes: true })).rejects.toMatchObject({ code: "nodeModulesNeeded" })
    expect(installed).toEqual([])
  })

  it("changes nothing when someone cancels", async () => {
    const { root } = await prepare(shop)
    interactive()

    expect(await init({})).toBe(130)
    expect(installed).toEqual([])
    await expect(access(path.join(root, "refracto.config.ts"))).rejects.toThrow("ENOENT")
  })

  it("adds nothing without a yes", async () => {
    await prepare(shop)

    await expect(init({ json: true })).rejects.toMatchObject({ code: "terminalNeeded", next: "refracto init --yes" })
    expect(installed).toEqual([])
  })

  it("needs a Storybook, and a repository", async () => {
    await prepare({ "package.json": "{}" })
    await expect(init({ yes: true })).rejects.toMatchObject({ code: "storybookNeeded" })

    process.chdir(await createTemporaryFolder())
    await expect(init({ yes: true })).rejects.toMatchObject({ code: "repositoryNeeded" })
    process.chdir(path.dirname(process.cwd()))
  })
})

it.each(["https://contoso@dev.azure.com/contoso/Web/_git/shop", "git@ssh.dev.azure.com:v3/contoso/Web/shop"])(
  "writes an Azure pipeline for %s",
  async (remote) => {
    const { root, read } = await prepare(shop)
    await runOrFail("git", ["remote", "add", "origin", remote], root)
    expect(await init({ yes: true, projectId: "shop" })).toBe(0)
    const yaml = await read("azure-pipelines-refracto.yml")
    expect(yaml).toContain("Refracto@0")
    expect(yaml).toContain("$(REFRACTO_AZURE_CAPTURE)")
    expect(yaml).toContain("https://app.refracto.dev/projects/shop")
    expect(yaml).toContain("artifact: refracto")
    await expect(access(path.join(root, WORKFLOW_PATH))).rejects.toMatchObject({ code: "ENOENT" })
  }
)

it("keeps self-hosted Azure agent capture independent of the farm", async () => {
  const { root, read } = await prepare(shop)
  await runOrFail("git", ["remote", "add", "origin", "https://dev.azure.com/org/proj/_git/shop"], root)
  expect(
    await init({ yes: true, projectId: "shop", dashboard: "https://review.example.com", captureOn: "azure" })
  ).toBe(0)
  const yaml = await read("azure-pipelines-refracto.yml")
  expect(yaml).toContain("playwright install")
  expect(yaml).not.toContain("captureConnection")
})

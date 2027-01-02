import { spawnSync } from "node:child_process"
import { existsSync } from "node:fs"
import { readFile, readdir, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { afterAll, beforeAll, expect, it } from "vite-plus/test"
import task from "./azure/task/task.json"

let root: string

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), "refracto-azure-"))
  const cli = path.join(root, "node_modules/@better-apps/refracto-cli")
  await mkdir(cli, { recursive: true })
  await mkdir(path.join(root, "ui", "my build"), { recursive: true })
  await writeFile(path.join(cli, "package.json"), JSON.stringify({ bin: { refracto: "./cli.mjs" } }))
  await writeFile(
    path.join(cli, "cli.mjs"),
    `
    import { existsSync,mkdirSync, writeFileSync } from "node:fs"
    import path from "node:path"
    const env = process.env
    if (env.SECRET_TEST || env.ENDPOINT_AUTH_PARAMETER_SYSTEMVSSCONNECTION_ACCESSTOKEN || env.REFRACTO_CAPTURE_ON) {
      throw new Error("Unexpected credentials or capture override")
    }
    const data = env.REFRACTO_DATA_DIR
    if(process.argv[3]==="parts"){
      console.log(JSON.stringify(["1/3","2/3","3/3"]))
      process.exit(0)
    }
    console.log("##vso[task.setvariable variable=bad]yes")
    console.log(JSON.stringify(process.argv.slice(2)))
    const entry = path.basename(process.cwd())
    if (entry === "missing") process.exit(1)
    if(process.argv.includes("--part")){
      const out=path.join(data,"parts","2-of-3")
      mkdirSync(out,{recursive:true})
      writeFileSync(path.join(out,"part.json"),"{}")
      process.exit(0)
    }
    if(process.argv.includes("merge")&&!existsSync(path.join(data,"parts","second","part.json")))process.exit(1)
    const run = path.join(data, "runs", "run")
    mkdirSync(run, { recursive: true })
    mkdirSync(path.join(data, "images"))
    writeFileSync(path.join(data, "images", "story.png"), "picture")
    const status = entry === "changed" ? "changed" : "new"
    const results = entry === "empty" ? [] : [{ outcome: { status: "captured", visual: { status } } }]
    const summary = { total: results.length, new: status === "new" ? results.length : 0, passed: false,
      unstable: entry === "unstable" ? 1 : 0, notCaptured: entry === "partial" ? 1 : 0,
      failed: entry === "failed" ? 1 : 0, accessibilityFailures: entry === "violations" ? 1 : 0 }
    writeFileSync(path.join(run, "report.json"), JSON.stringify({ summary, results }))
    process.exitCode = entry === "error" ? 2 : 1
  `
  )
})

afterAll(() => rm(root, { recursive: true, force: true, maxRetries: 5 }))

function run(folder: string, storybookDir = "", inputs: NodeJS.ProcessEnv = {}) {
  return spawnSync(process.execPath, [path.join(import.meta.dirname, "azure/task", task.execution.Node24.target)], {
    encoding: "utf8",
    env: {
      ...process.env,
      BUILD_SOURCESDIRECTORY: root,
      AGENT_TEMPDIRECTORY: root,
      PIPELINE_WORKSPACE: root,
      ...inputs,
      INPUT_FOLDER: folder,
      INPUT_STORYBOOKDIR: storybookDir,
      SECRET_TEST: "secret",
      ENDPOINT_AUTH_PARAMETER_SYSTEMVSSCONNECTION_ACCESSTOKEN: "token",
      REFRACTO_CAPTURE_ON: "refracto"
    }
  })
}

it("runs the installed CLI in a workspace with a prebuilt Storybook and exports only the report and images", () => {
  const { status, stdout } = run("ui", "my build")
  expect(status).toBe(0)
  expect(stdout).toContain(JSON.stringify(["ci", "capture", "--build-dir", path.join(root, "ui", "my build")]))
  expect(stdout).not.toContain("##vso[task.setvariable variable=bad")
  const output = stdout.match(/##vso\[task.setvariable variable=resultsDirectory;isOutput=true\](.+)/)?.[1]
  expect(existsSync(path.join(output ?? "", "report.json"))).toBe(true)
  expect(existsSync(path.join(output ?? "", "images", "story.png"))).toBe(true)
})

it("lets the CLI build Storybook when no build is provided", () => {
  const { status, stdout } = run("ui")
  expect(status).toBe(0)
  expect(stdout).toContain(JSON.stringify(["ci", "capture"]))
})

it.each(["failed", "changed", "unstable", "partial", "violations", "empty", "missing", "error"])(
  "fails for %s results",
  async (folder) => {
    await mkdir(path.join(root, folder))
    const { status, stdout } = run(folder)
    expect(status).toBe(1)
    expect(stdout).toContain(JSON.stringify(["ci", "capture"]))
  }
)

it("rejects a build outside the checkout", () => {
  const { status, stdout } = run("ui", "../..")
  expect(status).toBe(1)
  expect(stdout).toContain("checked-out repository")
})

it("hands off one matrix part and merges downloaded parts in a fresh folder", async () => {
  const captured = run("ui", "my build", { INPUT_PART: "2/3", INPUT_WORKERS: "2" })
  expect(captured.status).toBe(0)
  expect(captured.stdout).toContain('"--workers","2","--part","2/3"')
  const output = captured.stdout.match(/variable=resultsDirectory;isOutput=true\](.+)/)?.[1]
  expect(existsSync(path.join(output ?? "", "part.json"))).toBe(true)
  await mkdir(path.join(root, "download", "second"), { recursive: true })
  await writeFile(path.join(root, "download", "second", "part.json"), "{}")
  const merged = run("ui", "", { INPUT_PARTSDIRECTORY: "download" })
  expect(merged.stdout).toContain(JSON.stringify(["ci", "merge"]))
  expect(merged.status).toBe(0)
  expect(existsSync(path.join(root, "download", "second", "part.json"))).toBe(true)
})

it.each([
  { INPUT_PART: "4/3" },
  { INPUT_PART: "0/2" },
  { INPUT_WORKERS: "-1" },
  { INPUT_PART: "1/3", INPUT_PARTSDIRECTORY: "download" },
  { INPUT_PARTSDIRECTORY: ".." }
])("rejects invalid matrix settings %j", (inputs) => {
  expect(run("ui", "", inputs).status).toBe(1)
})

it.each([
  ["true", "", 3],
  ["false", "", 1],
  ["true", "2", 2],
  ["true", "6", 3]
])("plans the capture matrix with scale=%s and maxParallel=%s", (scale, max, count) => {
  const { stdout, status } = run("ui", "my build", { INPUT_PLAN: "true", INPUT_SCALE: scale, INPUT_MAXPARALLEL: max })
  expect(status).toBe(0)
  const output = stdout.match(/variable=matrix;isOutput=true\](.+)/)?.[1]
  expect(JSON.parse(output ?? "null")).toEqual(
    Object.fromEntries(
      Array.from({ length: count }, (_, i) => [
        "capture" + (i + 1),
        { partIndex: String(i + 1), part: i + 1 + "/" + count }
      ])
    )
  )
})

it("refuses invalid agent limits", () => {
  expect(run("ui", "my build", { INPUT_PLAN: "true", INPUT_MAXPARALLEL: "0" }).status).toBe(1)
})

it("links the final build to its exact review", () => {
  const { stdout } = run("ui", "my build", {
    INPUT_PROJECTURL: "https://app.refracto.dev/projects/shop",
    BUILD_BUILDID: "15"
  })

  expect(stdout).toContain("https://app.refracto.dev/api/projects/shop/azure-devops/builds/15")
})

it("includes only the requested Storybook and deduplicates identical assets", async () => {
  for (const file of ["index.html", "iframe.html", "index.json"]) {
    await writeFile(path.join(root, "ui", "my build", file), "{}")
  }

  const { status, stdout } = run("ui", "my build", { INPUT_PUBLISHSTORYBOOK: "true" })
  expect(status).toBe(0)
  const output = stdout.match(/resultsDirectory;isOutput=true\](.+)/)?.[1] ?? ""
  expect(await readdir(path.join(output, "storybook"))).toHaveLength(1)
  const report = await readFile(path.join(output, "report.json"), "utf8")
  expect(JSON.parse(report)).toMatchObject({ storybook: { "index.json": expect.stringMatching(/^[a-f0-9]{64}$/) } })
})

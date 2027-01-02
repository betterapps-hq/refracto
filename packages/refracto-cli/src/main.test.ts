import { writeFile } from "node:fs/promises"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { createTemporaryFolder } from "@better-apps/refracto/fixtures/temporaryFolder"
import { runCommand } from "@better-apps/refracto/project/processes"
import { PNG } from "pngjs"
import { expect, it, onTestFinished, vi } from "vite-plus/test"
import { createRunProject } from "./fixtures/runProject.ts"

// Each command starts a new Node process, which takes seconds on a busy machine.
vi.setConfig({ testTimeout: 30_000 })

it.each([
  ["no run for approval", ["approve"], "Add --run"],
  ["no story to show", ["show"], "also needs <story>"],
  ["an area for a script", ["show", "button", "--area", "1", "--json"], "leave --area out"],
  ["an unknown option", ["ci", "capture", "--fast"], "There is no option --fast."],
  ["a mistyped option", ["status", "--al"], "Did you mean --all?"],
  ["an option without its value", ["ignore", "button", "--reason", "--run"], "--reason needs a value."],
  ["a value for an option without one", ["status", "--all=false"], "--all takes no value."],
  ["a name too many", ["status", "button"], "has no use for button"],
  ["a picture too few", ["diff", "old.png"], "also needs <after>"],
  ["unsupported bulk rejection", ["reject", "button", "--all", "--run", "142"], "There is no option --all."],
  ["a group without a command", ["ci"], "Name a command after refracto ci."],
  ["issues to ignore without a reason", ["ignore", "button"], 'Give a reason, such as `--reason "Fix is planned"`.'],
  ["an empty reason", ["ignore", "button", "--reason", " "], "Give a reason"],
  ["a worker count that isn't a number", ["ci", "capture", "--workers", "many"], "whole number"],
  ["a mistyped command", ["statsu"], "Did you mean status?"],
  ["named stories in a part", ["ci", "capture", "button", "--part", "1/2"], "Use story names or --part, not both."],
  [
    "named stories that changed",
    ["ci", "capture", "button", "--only-changed"],
    "Use story names or --only-changed, not both."
  ]
])("exits with 2 for %s", async (_name, args, message) => {
  const project = await createRunProject()
  const { code, output } = await project.refracto(...args)

  expect(output).toContain(message)
  expect(code).toBe(2)
})

it("exits with 2 for named stories on a build machine, whose check is about the whole project", async () => {
  const project = await createRunProject()
  vi.stubEnv("GITHUB_ACTIONS", "true")
  onTestFinished(() => void vi.unstubAllEnvs())
  const { code, output } = await project.refracto("ci", "capture", "button")

  expect(output).toContain("On GitHub Actions, a run has to be about every story.")
  expect(code).toBe(2)
})

it("compares two pictures in a folder without a project, and ends with the code that fits", async () => {
  const folder = await createTemporaryFolder()

  const draw = (gray: number) => {
    const picture = new PNG({ width: 4, height: 4 })
    picture.data.fill(gray)

    return PNG.sync.write(picture)
  }

  await Promise.all([
    writeFile(path.join(folder, "old.png"), draw(255)),
    writeFile(path.join(folder, "new.png"), draw(200))
  ])
  const main = fileURLToPath(new URL("main.ts", import.meta.url))
  const compare = (...args: string[]) => runCommand("node", [main, "diff", ...args], folder)

  const [same, different, missing] = await Promise.all([
    compare("old.png", "old.png"),
    compare("old.png", "new.png", "--json"),
    compare("old.png", "typo.png", "--json")
  ])

  expect(same.code).toBe(0)
  expect(different.code).toBe(1)
  expect(JSON.parse(different.output)).toMatchObject({ share: 1, difference: "new.difference.png" })
  expect(JSON.parse(missing.output)).toEqual({
    error: { code: "failed", message: "There is no file typo.png.", next: null }
  })
  expect(missing.code).toBe(2)
})

it("passes the configured artifact lifetimes to the workflow", async () => {
  const project = await createRunProject()
  vi.stubEnv("REFRACTO_ARTIFACT_DAYS", "8")
  vi.stubEnv("REFRACTO_VERIFIED_DAYS", "12")
  onTestFinished(() => {
    vi.unstubAllEnvs()
  })
  const { code, output } = await project.refracto("ci", "retention", "--json")
  expect(code).toBe(0)
  expect(JSON.parse(output)).toEqual({ artifactDays: 8, verifiedDays: 12 })
})

it("says which version it is", async () => {
  const project = await createRunProject()
  const [text, json] = await Promise.all([project.refracto("--version"), project.refracto("--version", "--json")])

  expect(text).toMatchObject({ code: 0, output: expect.stringMatching(/^\d+\.\d+\.\d+\S*\s*$/) })
  expect(JSON.parse(json.output)).toEqual({ version: text.output.trim() })
})

it("explains a command that is part of a group with everything that people type for it", async () => {
  const project = await createRunProject()
  const { code, output } = await project.refracto("ci", "parts", "--help")

  expect(output).toContain("refracto ci parts [options]")
  expect(output).toContain("--build-dir <folder>")
  expect(output).toContain("--no-accessibility")
  expect(code).toBe(0)
})

it("keeps the command that only our own workflow uses out of the help and the suggestions", async () => {
  const project = await createRunProject()
  const [help, typo] = await Promise.all([project.refracto("ci", "--help"), project.refracto("ci", "folow")])

  expect(help.output).toContain("merge")
  expect(help.output).not.toContain("follow")
  expect(typo.output).not.toContain("follow")
})

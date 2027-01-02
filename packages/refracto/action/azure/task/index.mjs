import { spawn } from "node:child_process"
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  renameSync
} from "node:fs"
import { createRequire } from "node:module"
import path from "node:path"
import { createInterface } from "node:readline"

// The agent interprets logging commands even when they occur in a story title or build log.
function log(text) {
  process.stdout.write(text.replaceAll(/##(vso)?\[/gi, "# #$1[") + "\n")
}

function inside(root, directory) {
  const resolved = realpathSync(directory)
  const relative = path.relative(root, resolved)

  if (path.isAbsolute(relative) || relative === ".." || relative.startsWith(".." + path.sep)) {
    throw new Error("Choose a folder in the checked-out repository.")
  }

  return resolved
}

function invoke(cwd, data, args) {
  const require = createRequire(path.join(cwd, "package.json"))
  const manifest = require.resolve("@better-apps/refracto-cli/package.json")
  const cli = path.resolve(path.dirname(manifest), require(manifest).bin.refracto)

  // Agent task handlers receive service connections and secret variables that a build shouldn't inherit.
  const env = { CI: "true", TF_BUILD: "True", REFRACTO_DATA_DIR: data }

  for (const [key, value] of Object.entries(process.env)) {
    if (
      /^(PATH|HOME|USERPROFILE|SYSTEMROOT|COMSPEC|PATHEXT|TEMP|TMP|TMPDIR|LOCALAPPDATA|APPDATA|LANG|LC_ALL|PLAYWRIGHT_BROWSERS_PATH|PNPM_HOME)$/i.test(
        key
      )
    ) {
      env[key] = value
    }
  }

  const child = spawn("node", [cli, "ci", ...args], { cwd, env, stdio: ["ignore", "pipe", "pipe"] })

  for (const input of [child.stdout, child.stderr]) {
    createInterface({ input }).on("line", log)
  }

  return new Promise((resolve, reject) => {
    child.once("error", reject)
    child.once("close", resolve)
  })
}

function expose(output) {
  const escaped = output.replaceAll("%", "%AZP25").replaceAll("\n", "%0A").replaceAll("\r", "%0D")
  process.stdout.write("##vso[task.setvariable variable=resultsDirectory;isOutput=true]" + escaped + "\n")
}

async function run() {
  const root = realpathSync(process.env.BUILD_SOURCESDIRECTORY)
  const cwd = inside(root, path.resolve(root, process.env.INPUT_FOLDER || "."))
  const prebuilt = process.env.INPUT_STORYBOOKDIR?.trim()
  const args = prebuilt ? ["--build-dir", inside(root, path.resolve(cwd, prebuilt))] : []
  const data = mkdtempSync(path.join(process.env.AGENT_TEMPDIRECTORY, "refracto-"))
  const part = process.env.INPUT_PART?.trim()
  const workers = process.env.INPUT_WORKERS?.trim()
  const parts = process.env.INPUT_PARTSDIRECTORY?.trim()

  if (parts && (prebuilt || part || workers)) {
    throw new Error("Use partsDirectory on its own in the merge job.")
  }

  if (workers) {
    if (!/^[1-9]\d*$/.test(workers)) {
      throw new Error("Use a positive number of browser workers.")
    }

    args.push("--workers", workers)
  }

  if (part) {
    const [index, count] = part.split("/").map(Number)

    if (!/^[1-9]\d*\/[1-9]\d*$/.test(part) || index > count || !Number.isSafeInteger(count)) {
      throw new Error("Choose a capture part such as 2/4.")
    }

    const result = await invoke(cwd, data, ["capture", ...args, "--part", part])
    const output = path.join(data, "parts", index + "-of-" + count)

    if (result !== 0 || !existsSync(path.join(output, "part.json"))) {
      throw new Error("The capture part is missing or incomplete.")
    }

    expose(output)
    log("Captured part " + part + ". Merge all parts before publishing.")

    return
  }

  if (parts) {
    const workspace = realpathSync(process.env.PIPELINE_WORKSPACE)
    const input = inside(workspace, path.resolve(workspace, parts))

    if (input === workspace || !readdirSync(input).length) {
      throw new Error("Select the folder containing downloaded parts.")
    }

    cpSync(input, path.join(data, "parts"), { recursive: true })
  }

  const code = await invoke(cwd, data, parts ? ["merge"] : ["capture", ...args])

  const runs = path.join(data, "runs")

  const reports = existsSync(runs)
    ? readdirSync(runs)
        .map((id) => path.join(runs, id, "report.json"))
        .filter((file) => existsSync(file))
    : []

  if (reports.length !== 1) {
    throw new Error("Refracto couldn't find a single report. Check the capture log and enable the JSON reporter.")
  }

  const [report] = reports
  const { summary, results } = JSON.parse(readFileSync(report, "utf8"))

  if (!Array.isArray(results) || !results.length || results.length !== summary.total) {
    throw new Error("The capture report is empty or incomplete.")
  }

  const output = path.join(data, "results")
  mkdirSync(output)
  renameSync(report, path.join(output, "report.json"))
  const images = path.join(data, "images")

  if (existsSync(images)) {
    renameSync(images, path.join(output, "images"))
  }

  expose(output)

  // With no baseline, the CLI exits 1 for new screenshots. Only waive that specific review decision.
  const allNew =
    summary.new === summary.total &&
    results.every((result) => result.outcome.status === "captured" && result.outcome.visual.status === "new")

  if (
    summary.failed !== 0 ||
    summary.notCaptured !== 0 ||
    summary.unstable !== 0 ||
    summary.accessibilityFailures !== 0 ||
    !((code === 0 && summary.passed === true) || (code === 1 && summary.passed === false && allNew))
  ) {
    throw new Error("Check the report for failed, missing or unstable screenshots and accessibility issues.")
  }

  log("Screenshots captured: " + results.length + ". The trusted publisher checks the approved baselines.")
}

try {
  await run()
} catch (error) {
  log(error.message)
  process.exitCode = 1
}

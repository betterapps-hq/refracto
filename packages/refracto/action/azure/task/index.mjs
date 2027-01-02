import { spawn } from "node:child_process"
import { createHash } from "node:crypto"
import { writeFileSync, lstatSync } from "node:fs"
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
  if (text === "Run refracto open to go through the results.") {
    return
  }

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

function invoke(cwd, data, args, stdout = log) {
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

  const connection = process.env.INPUT_CAPTURECONNECTION?.trim()

  if (connection) {
    if (!connection.startsWith("{")) {
      throw new Error("Set the capture connection to a secret pipeline variable from Refracto.")
    }

    env.REFRACTO_AZURE_CAPTURE = connection
  }

  const child = spawn("node", [cli, "ci", ...args], { cwd, env, stdio: ["ignore", "pipe", "pipe"] })

  for (const input of [child.stdout, child.stderr]) {
    createInterface({ input }).on("line", input === child.stdout ? stdout : log)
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

function reviewLink() {
  const address = process.env.INPUT_PROJECTURL?.trim()
  const build = process.env.BUILD_BUILDID

  if (!address || !build) {
    return
  }

  const url = new URL(address)

  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    !/^\/projects\/[a-z0-9]{1,20}\/?$/.test(url.pathname) ||
    !/^[1-9]\d*$/.test(build)
  ) {
    throw new Error("Use an HTTPS dashboard project URL ending in /projects/<projectId>.")
  }

  log(
    "Review after publication: " +
      url.origin +
      "/api" +
      url.pathname.replace(/\/$/, "") +
      "/azure-devops/builds/" +
      build
  )
}

async function plan(cwd, data, args) {
  const scale = (process.env.INPUT_SCALE || "true").toLowerCase()
  const max = process.env.INPUT_MAXPARALLEL?.trim()

  if (!["true", "false"].includes(scale) || (max && (!/^[1-9]\d*$/.test(max) || !Number.isSafeInteger(Number(max))))) {
    throw new Error("Set scale to true or false and maxParallel to a positive integer or leave it empty.")
  }

  let count = 1

  if (scale === "true" && max !== "1") {
    const lines = []
    const code = await invoke(cwd, data, ["parts", ...args], (line) => lines.push(line))
    const parts = code === 0 && lines.length === 1 ? JSON.parse(lines[0]) : null

    if (!Array.isArray(parts) || !parts.length || !parts.every((part, i) => part === i + 1 + "/" + parts.length)) {
      throw new Error("Refracto couldn't plan the capture jobs.")
    }

    count = Math.min(parts.length, max ? Number(max) : parts.length)
  }

  const matrix = Object.fromEntries(
    Array.from({ length: count }, (_, i) => [
      "capture" + (i + 1),
      { partIndex: String(i + 1), part: i + 1 + "/" + count }
    ])
  )

  process.stdout.write("##vso[task.setvariable variable=matrix;isOutput=true]" + JSON.stringify(matrix) + "\n")
  log("Planned capture jobs: " + count)
}

function storybook(directory, output) {
  const entries = Object.create(null)
  const assets = path.join(output, "storybook")
  mkdirSync(assets)
  let total = 0

  function visit(relative) {
    for (const name of readdirSync(path.join(directory, relative))) {
      const file = path.join(relative, name)
      const source = path.join(directory, file)
      const entry = lstatSync(source)

      if (entry.isDirectory()) {
        visit(file)
        continue
      }

      total += entry.size

      if (total > 256 * 1024 * 1024) {
        throw new Error("The Storybook build exceeds 256 MB.")
      }

      if (!entry.isFile() || entry.size > 16 * 1024 * 1024) {
        throw new Error("Storybook must contain only regular files up to 16 MB.")
      }

      const bytes = readFileSync(source)
      const hash = createHash("sha256").update(bytes).digest("hex")
      entries[file.split(path.sep).map(encodeURIComponent).join("/")] = hash
      writeFileSync(path.join(assets, hash), bytes)
    }
  }

  visit("")

  if (!entries["index.html"] || !entries["iframe.html"] || !entries["index.json"]) {
    throw new Error("Choose a complete Storybook build.")
  }

  return entries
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

  if (process.env.INPUT_PLAN?.toLowerCase() === "true") {
    if (!prebuilt || parts || workers || part) {
      throw new Error("Use plan with a prebuilt Storybook and no capture or merge options.")
    }

    await plan(cwd, data, args)

    return
  }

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

  if (process.env.INPUT_PUBLISHSTORYBOOK?.toLowerCase() === "true") {
    if (!prebuilt) {
      throw new Error("Set storybookDir to include a preview.")
    }

    const content = JSON.parse(readFileSync(report, "utf8"))
    content.storybook = storybook(inside(root, path.resolve(cwd, prebuilt)), output)
    writeFileSync(path.join(output, "report.json"), JSON.stringify(content))
  } else {
    renameSync(report, path.join(output, "report.json"))
  }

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
  reviewLink()
}

try {
  await run()
} catch (error) {
  log(error.message)
  process.exitCode = 1
}

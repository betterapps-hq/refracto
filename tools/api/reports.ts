import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs"
import { resolve } from "node:path"
import { commands } from "./commands.ts"
import { extract } from "./extract.ts"
import { openApi } from "./openapi.ts"

const update = process.argv.includes("--update")
const folder = resolve("api-reports")
const expected = new Set<string>()
const changed: string[] = []

mkdirSync(folder, { recursive: true })

function save(file: string, content: string) {
  if (expected.has(file)) {
    throw new Error("Duplicate API baseline: " + file)
  }

  expected.add(file)
  const path = resolve(folder, file)
  const normalized = content.replaceAll("\r\n", "\n")

  if (existsSync(path) && readFileSync(path, "utf8").replaceAll("\r\n", "\n") === normalized) {
    return
  }

  if (update) {
    writeFileSync(path, normalized)
  } else {
    changed.push(file)
  }
}

const { success, bins } = extract(save)

save("better-apps-refracto-cli.commands.json", JSON.stringify(await commands(bins), null, 2) + "\n")

for (const [name, spec] of Object.entries(openApi())) {
  save("better-apps-refracto-" + name + ".openapi.json", JSON.stringify(spec, null, 2) + "\n")
}

const stale = readdirSync(folder).filter(
  (file) => /\.(api\.md|openapi\.json|commands\.json)$/.test(file) && !expected.has(file)
)

if (stale.length) {
  console.error("Review and remove obsolete reports:", stale)
}

if (changed.length) {
  console.error("API changed. Review the changes and run pnpm api:update if intentional.", changed)
}

if (!success || stale.length || changed.length) {
  process.exitCode = 1
} else {
  process.stdout.write(expected.size + " API reports " + (update ? "updated" : "verified") + "\n")
}

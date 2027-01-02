import { cpSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"

const read = (file) => JSON.parse(readFileSync(path.join(import.meta.dirname, file), "utf8"))
const extension = read("vss-extension.json")
const task = read("task/task.json")
const production = process.argv[2] === "public"

if (!production && process.argv[2] !== "private") {
  throw new Error("Choose public or private.")
}

const directory = path.resolve(import.meta.dirname, "../../../../dist/azure", process.argv[2])

mkdirSync(directory, { recursive: true })

const write = (file, value) => writeFileSync(path.join(directory, file), value)

const copy = (from, to = from) =>
  cpSync(path.join(import.meta.dirname, from), path.join(directory, to), { recursive: true })

copy("task")

copy("settings")

write(
  "settings/page.mjs",
  readFileSync(path.join(import.meta.dirname, "settings/page.mjs"), "utf8").replace(
    "azure-devops-extension-sdk",
    "./SDK.js"
  )
)

copy("task/icon.png", "settings/icon.png")

const sdk = fileURLToPath(import.meta.resolve("azure-devops-extension-sdk"))

cpSync(sdk, path.join(directory, "settings/SDK.js"))

cpSync(path.resolve(sdk, "../../LICENSE"), path.join(directory, "settings/SDK-LICENSE.txt"))

if (production) {
  extension.public = true
  extension.name = "Refracto Visual Testing"
  extension.id = "refracto"
  extension.contributions[0].id = "refracto-task"
  task.id = "ce2b3428-2d77-4dd9-a203-c1e6d8dc888a"
  task.name = "Refracto"
  task.friendlyName = extension.name
}

extension.files[1].contentType = "application/javascript"

extension.scopes = ["vso.build", "vso.code_write"]

for (const file of ["index.html", "icon.png", "page.mjs", "setup.mjs", "SDK.js", "SDK-LICENSE.txt"]) {
  extension.files.push({
    path: "settings/" + file,
    addressable: true,
    ...(file.endsWith(".mjs") && { contentType: "application/javascript" })
  })
}

extension.contributions.push({
  id: extension.id + "-settings",
  type: "ms.vss-web.hub",
  targets: ["ms.vss-web.project-admin-hub-group"],
  properties: { name: production ? "Refracto" : "Refracto (Dev)", uri: "settings/index.html" }
})

const overview = readFileSync(path.join(import.meta.dirname, "overview.md"), "utf8")

write("overview.md", production ? overview.replaceAll("RefractoDev@0", "Refracto@0") : overview)

write("vss-extension.json", JSON.stringify(extension, null, 2))

write("task/task.json", JSON.stringify(task, null, 2))

import { writeFile } from "node:fs/promises"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { localObjects } from "@better-apps/refracto/adapters/localObjects"
import { runsIn } from "@better-apps/refracto/adapters/objectStorage"
import type { BaselineEntry } from "@better-apps/refracto/contracts/baselines"
import { applyDecisions } from "@better-apps/refracto/engine/decisions"
import { createRun } from "@better-apps/refracto/fixtures/results"
import { createTemporaryFolder } from "@better-apps/refracto/fixtures/temporaryFolder"
import { runCommand } from "@better-apps/refracto/project/processes"
import { storedBaselines } from "@better-apps/refracto/project/storedBaselines"
import { vi, onTestFinished } from "vite-plus/test"

const main = fileURLToPath(new URL("../main.ts", import.meta.url))

/** The CI job, checkout and dashboard each have their own storage. */
export async function createRunProject() {
  const directory = await createTemporaryFolder()
  const dataDir = await createTemporaryFolder()
  const storage = await createTemporaryFolder()
  vi.stubEnv("REFRACTO_DATA_DIR", dataDir)
  onTestFinished(() => {
    vi.unstubAllEnvs()
  })
  await writeFile(path.join(directory, "package.json"), `{ "name": "shop", "type":"module" }`)
  const records = runsIn(localObjects(path.join(dataDir, "runs")))
  const snapshots = storedBaselines(localObjects(storage))

  async function connectSnapshots() {
    const file = path.join(directory, "refracto.config.ts")

    const load = (name: string) =>
      JSON.stringify(new URL("../../../refracto/src/" + name + ".ts", import.meta.url).href)

    const config = `import { localObjects } from ${load("adapters/localObjects")}
import { runsIn } from ${load("adapters/objectStorage")}
import { storedBaselines } from ${load("project/storedBaselines")}
const records = {...runsIn(localObjects(${JSON.stringify(path.join(dataDir, "runs"))})), ...storedBaselines(localObjects(${JSON.stringify(storage)}))}
`

    const { readFile } = await import("node:fs/promises")
    const source = await readFile(file, "utf8").catch(() => "export default {}")
    await writeFile(file, config + source.replace("export default {", "export default { records,"))
  }

  return {
    directory,
    dataDir,
    refracto: (...args: string[]) => runCommand("node", [main, "--cwd", directory, ...args], directory),
    loadLatestRun: () => records.loadRun(),
    async approve() {
      const run = (await records.loadRun())!
      const decisions = run.results.map(({ key }) => ({ key, part: "image", decision: "accepted" }) as const)
      await snapshots.updateBaselines(run, applyDecisions(run, decisions).changes)
      await connectSnapshots()
    },
    async saveBaselines(entries: Record<string, BaselineEntry>) {
      await snapshots.updateBaselines(
        { ...createRun([]), branch: "main" },
        Object.entries(entries).map(([key, to]) => ({ key, from: null, to }))
      )
      await connectSnapshots()
    }
  }
}

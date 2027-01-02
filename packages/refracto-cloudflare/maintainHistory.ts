import { githubHistory } from "@better-apps/refracto/adapters/github/history"
import { removePreview } from "@better-apps/refracto/adapters/previewRetention"
import { projectFiles } from "@better-apps/refracto/adapters/projectObjects"
import { pruneHistory } from "@better-apps/refracto/adapters/retention"
import { reviewPublisher } from "@better-apps/refracto/adapters/reviewPublisher"
import { runCommand } from "@better-apps/refracto/project/processes"
import { baselineImages } from "@better-apps/refracto/project/storedBaselines"
import { RetentionPolicy } from "@better-apps/refracto/retentionPolicy"
import { findProjectId } from "@better-apps/refracto/reviewAddress"
import { r2FromEnvironment } from "./src/r2.ts"
import { pruneAssets } from "./src/storybookManifest.ts"
import { storybooksIn } from "./src/storybooksIn.ts"

const { GITHUB_REPOSITORY: repository, GITHUB_TOKEN: token, REFRACTO_CLI_ADDRESS: cli } = process.env

if (!repository || !token) {
  throw new Error("GitHub credentials are missing.")
}

const github = githubHistory({ repository, readToken: async () => token })
const organization = "betterapps"
const policy = RetentionPolicy.fromEnvironment(process.env)
const projects = new Map([["packages/refracto", "refracto"]])

if (cli) {
  const id = findProjectId(cli)

  if (!id || id === "refracto") {
    throw new Error("Invalid CLI project address.")
  }

  projects.set("packages/refracto-cli", id)
}

const bucket = r2FromEnvironment(process.env)

for (const project of projects.values()) {
  const objects = projectFiles(bucket, { organization, project })
  const { REFRACTO_PUBLISHER: address, REFRACTO_PUBLISH_KEY: key } = process.env

  if (address && key) {
    const publisher = reviewPublisher({ address, key, organization, project })
    const remove = objects.delete.bind(objects)
    objects.delete = async (keys) => {
      const hashes = keys.filter((k) => k.startsWith("images/")).map((k) => k.slice("images/".length, -4))

      if (hashes.length) {
        await publisher.retire(hashes)
      }

      await remove(keys.filter((k) => !k.startsWith("images/")))
    }
  } else if (process.env.REFRACTO_PRUNE === "true" && (await objects.has("farm-index"))) {
    throw new Error("Set REFRACTO_PUBLISHER and REFRACTO_PUBLISH_KEY before pruning indexed images.")
  }

  if (process.env.REFRACTO_PRUNE === "true" && (await github.isIdle())) {
    await pruneHistory(objects, {
      ...github,
      policy,
      now: Date.now(),
      baselines: () => baselineImages(objects),
      invalidate: async (ids) => invalidateRows(project, ids),
      hasPreview: async (id) => storybooksIn(objects).has(id),
      removePreview: async (number, id) => removePreview(objects, number, id)
    })
    await pruneAssets(objects, () => github.isIdle())
  }
}

/** Cached summaries can contain reviewer details and links to images. The dashboard rebuilds retained rows from R2. */
async function invalidateRows(project: string, ids: readonly string[]) {
  const database = process.env.REFRACTO_DATABASE_ID

  if (!database) {
    throw new Error("The dashboard database ID is missing.")
  }

  const sql = "DELETE FROM runs WHERE project_id = ? AND id IN (SELECT value FROM json_each(?))"

  for (let start = 0; start < ids.length; start += 100) {
    const params = [project, JSON.stringify(ids.slice(start, start + 100))]

    const { code } = await runCommand(
      "cf",
      ["d1", "query", database, "--body", JSON.stringify({ sql, params })],
      process.cwd()
    )

    if (code !== 0) {
      throw new Error("Could not clear cached run summaries.")
    }
  }
}

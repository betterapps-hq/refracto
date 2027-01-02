import { mkdtempDisposable } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { uploadBuild } from "../adapters/storybookUpload.ts"
import { contentTypeOf } from "../engine/contentTypes.ts"
import { projectApi, storybookAddress } from "../reviewAddress.ts"
import { buildStorybook } from "./buildStorybook.ts"
import type { ReportProgress } from "./progress.ts"

export async function publishStorybook(
  dashboard: string,
  key: string,
  directory: string | undefined,
  report: ReportProgress,
  buildScript?: string
) {
  const endpoint = projectApi(dashboard) + "/storybook"

  async function put(path: string, bytes: Uint8Array, contentType: string) {
    const response = await fetch(new URL(endpoint + path), {
      method: "PUT",
      headers: { authorization: "Bearer " + key, "content-type": contentType },
      redirect: "error",
      body: Buffer.from(bytes)
    })

    if (!response.ok) {
      throw new Error(
        response.status === 409
          ? "Someone else published Storybook during this upload. Publish again to replace their version."
          : `The dashboard refused the Storybook upload (HTTP ${response.status}). Check your project access.`
      )
    }

    return true
  }

  await using scratch = directory === undefined ? await mkdtempDisposable(path.join(tmpdir(), "refracto-")) : null
  const buildDir = scratch ? scratch.path : path.resolve(directory!)

  if (scratch) {
    await buildStorybook({ projectDir: process.cwd(), outputDir: buildDir, buildScript }, report)
  }

  await uploadBuild({
    name: "Storybook",
    listAssets: async () => [],
    has: async () => false,
    putAsset: (hash, bytes, file) => put("/assets/" + hash, bytes, contentTypeOf(file)),
    putManifest: (_id, bytes) => put("", bytes, "application/json")
  }).save("production", buildDir)

  return { url: storybookAddress(dashboard, "production") }
}

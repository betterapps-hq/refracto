import { mkdtempDisposable } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { storybookUpload } from "../adapters/storybookUpload.ts"
import type { ObjectStore } from "../contracts/objectStore.ts"
import { contentTypeOf } from "../engine/contentTypes.ts"
import { storybookAddress } from "../reviewAddress.ts"
import { buildStorybook } from "./buildStorybook.ts"
import type { ReportProgress } from "./progress.ts"

export async function publishStorybook(
  dashboard: string,
  key: string,
  directory: string | undefined,
  report: ReportProgress,
  buildScript?: string
) {
  const endpoint = new URL(dashboard + "/api/uploads")

  async function send(method: string, name?: string, bytes?: Uint8Array) {
    const url = new URL(endpoint)

    if (name) {
      url.searchParams.set("key", name)
    }

    const response = await fetch(url, {
      method,
      headers: { authorization: "Bearer " + key },
      redirect: "error",
      ...(bytes && { body: Buffer.from(bytes) })
    })

    if (!response.ok) {
      throw new Error(
        response.status === 409
          ? "Someone else published Storybook during this upload. Publish again to replace their version."
          : `The dashboard refused the Storybook upload (HTTP ${response.status}). Check your project access.`
      )
    }
  }

  await using scratch = directory === undefined ? await mkdtempDisposable(path.join(tmpdir(), "refracto-")) : null
  const buildDir = scratch ? scratch.path : path.resolve(directory!)

  if (scratch) {
    await buildStorybook({ projectDir: process.cwd(), outputDir: buildDir, buildScript }, report)
  }

  const objects: ObjectStore = {
    name: "Storybook",
    has: async () => false,
    list: async () => [],
    read: async () => null,
    async write(name, bytes) {
      await send("PUT", name, bytes)

      return true
    }
  }

  await storybookUpload(objects, contentTypeOf).save("production", buildDir)

  return { url: storybookAddress(dashboard, "production") }
}

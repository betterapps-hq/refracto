import { Unzip, UnzipInflate } from "fflate"
import { z } from "zod"
import type { AzureProject } from "./build.ts"
import { azureApi, azureAuthorization, azureRoot } from "./pullRequests.ts"

const artifact = z.object({
  name: z.string(),
  resource: z.object({ type: z.literal("PipelineArtifact"), downloadUrl: z.url() })
})

const MAX_IMAGE_BYTES = 16 * 1024 * 1024
const imagePath = (hash: string) => "images/" + hash.slice(0, 2) + "/" + hash + ".png"

/** Read the Azure ZIP as a stream. Only requested hashes can produce an image. Nothing is extracted to disk. */
async function* archiveImages(
  body: ReadableStream<Uint8Array>,
  name: string,
  hashes: readonly string[],
  path = imagePath
) {
  const wanted = new Map(hashes.map((hash) => [name + "/" + path(hash), hash]))
  const ready: { hash: string; bytes: Buffer }[] = []

  const zip = new Unzip((entry) => {
    const hash = wanted.get(entry.name)

    if (!hash) {
      return
    }

    const chunks: Uint8Array[] = []
    let length = 0

    entry.ondata = (error, data, final) => {
      if (error) {
        throw error
      }

      length += data.length

      if (length > MAX_IMAGE_BYTES) {
        throw new Error("The Azure screenshot is too large.")
      }

      chunks.push(data)

      if (final) {
        ready.push({ hash, bytes: Buffer.concat(chunks) })
        wanted.delete(entry.name)
      }
    }

    entry.start()
  })

  zip.register(UnzipInflate)
  const reader = body.getReader()

  try {
    while (wanted.size) {
      const { done, value } = await reader.read()

      if (done) {
        throw new Error("The Azure artifact is missing screenshots.")
      }

      // Bound how much an individual push can inflate before we check the output size.
      const step = 8192

      for (let offset = 0; offset < value.length; offset += step) {
        zip.push(value.subarray(offset, offset + step))
        yield* ready
        ready.length = 0
      }
    }
  } finally {
    await reader.cancel()
  }
}

/** Azure lists the artifact on the verified build. Never follow a URL supplied by the PR or pass the token to a redirect. */
export async function azureArtifact(project: AzureProject, buildId: number, name: string) {
  const api = azureApi(azureRoot(project) + "/_apis", project.readToken)
  const response = await api("/build/builds/" + buildId + "/artifacts?artifactName=" + encodeURIComponent(name))
  const result = artifact.parse(await response.json())
  const url = new URL(result.resource.downloadUrl)

  if (
    result.name !== name ||
    url.protocol !== "https:" ||
    !url.hostname.endsWith(".artifacts.visualstudio.com") ||
    url.port ||
    url.username ||
    url.password
  ) {
    throw new Error("Azure returned an unexpected artifact location.")
  }

  async function download(entry: URL) {
    const found = await fetch(entry, {
      redirect: "manual",
      headers: {
        authorization: azureAuthorization(await project.readToken()),
        "x-vss-forcemsapassthrough": "true",
        "x-tfs-fedauthredirect": "Suppress"
      }
    })

    if (!found.ok || !found.body) {
      throw new Error("Cannot read the Azure artifact (HTTP " + found.status + ").")
    }

    return found.body
  }

  async function file(path: string, limit: number) {
    const entry = new URL(url)
    entry.search = new URLSearchParams({ format: "file", subPath: "/" + path }).toString()
    const reader = (await download(entry)).getReader()
    const chunks: Uint8Array[] = []
    let length = 0

    try {
      for (;;) {
        const { done, value } = await reader.read()

        if (done) {
          break
        }

        length += value.length

        if (length > limit) {
          throw new Error("The Azure artifact file is too large.")
        }

        chunks.push(value)
      }
    } finally {
      await reader.cancel()
    }

    return Buffer.concat(chunks)
  }

  return {
    async report() {
      return (await file("report.json", 32 * 1024 * 1024)).toString("utf8")
    },
    async *assets(hashes: readonly string[]) {
      if (hashes.length) {
        yield* archiveImages(await download(url), name, hashes, (hash) => "storybook/" + hash)
      }
    },
    async *images(hashes: readonly string[]) {
      // Fetch a small change directly. Beyond one batch of requests, stream the build artifact once.
      if (hashes.length > 6) {
        yield* archiveImages(await download(url), name, hashes)

        return
      }

      for (const hash of hashes) {
        yield { hash, bytes: await file(imagePath(hash), MAX_IMAGE_BYTES) }
      }
    }
  }
}

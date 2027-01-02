import { z } from "zod"
import { manifestSchema } from "../adapters/manifests.ts"
import { uploadBuild } from "../adapters/storybookUpload.ts"
import type { ImageStore } from "../contracts/blobStore.ts"
import type { RunStore } from "../contracts/recordStore.ts"
import type { StartedRun } from "../contracts/startedRun.ts"
import { contentTypeOf } from "../engine/contentTypes.ts"
import { proveRun } from "../farm/proveRun.ts"
import { isWebp, pictureType } from "../pngSize.ts"
import { dashboardAddress, projectApi } from "../reviewAddress.ts"
import { joinRun, openSlices, readsAll } from "../slicedRun.ts"
import type { ResolvedConfig } from "./config.ts"
import { readRunStream, runStream, runType } from "./runStream.ts"
import { baselineReader } from "./storedBaselines.ts"

interface Options {
  method?: "HEAD" | "POST" | "PUT"
  headers?: Record<string, string>
  query?: Record<string, string>
  body?: BodyInit
}

export function dashboardClient(address: string, folder: string, proof = proveRun(address)) {
  const base = dashboardAddress(address)

  if (!base) {
    throw new Error("Use the HTTPS dashboard address, including the project path for a shared dashboard.")
  }

  const api = projectApi(base)

  async function request(path: string, options: Options = {}) {
    const url = new URL(api + "/" + path)
    url.search = new URLSearchParams({ folder, ...options.query }).toString()
    const { method = "GET", body, headers } = options

    const response = await fetch(url, {
      method,
      redirect: "error",
      headers: { ...headers, authorization: "Bearer " + (await proof()) },
      ...(body !== undefined && { body, duplex: "half" })
    })

    if (response.status === 404 && (method === "GET" || method === "HEAD")) {
      return null
    }

    if (!response.ok) {
      throw new Error(
        `The dashboard refused the request (HTTP ${response.status}). Check the project address and workflow permissions.`
      )
    }

    return response
  }

  async function get(path: string, query?: Record<string, string>) {
    const response = await request(path, query ? { query } : {})

    if (!response) {
      throw new Error("The dashboard couldn’t find this resource.")
    }

    return response
  }

  const baselines = baselineReader(async (branch) =>
    z.array(manifestSchema).parse(await (await get("baselines", { branch })).json())
  )

  async function readImage(path: string, length?: number) {
    const response = await request(path, length === undefined ? {} : { query: { length: String(length) } })

    return response ? await response.bytes() : null
  }

  return { request, get, baselines, readImage }
}

const json = (value: StartedRun | { runId: string }) => ({
  headers: { "content-type": "application/json" },
  body: JSON.stringify(value)
})

const hashes = z.array(z.string().regex(/^[a-f0-9]{64}$/))

export function dashboardPublisher(address: string, folder: string, run: string, proof = proveRun(address)) {
  const { request, get, baselines, readImage } = dashboardClient(address, folder, proof)
  const name = "Refracto dashboard"

  function runPath(id: string) {
    if (id !== run) {
      throw new Error("This publisher belongs to a different run.")
    }

    return "runs/" + encodeURIComponent(id)
  }

  async function list(resource: string, limit = Number.MAX_SAFE_INTEGER) {
    const items: string[] = []

    while (items.length < limit) {
      const size = Math.min(limit - items.length, 1000)
      const after = items.at(-1)
      const response = await get(resource, { limit: String(size), ...(after && { after }) })
      const page = hashes.parse(await response.json())
      items.push(...page)

      if (page.length < size) {
        break
      }
    }

    return items
  }

  const put = async (path: string, bytes: Uint8Array, type: string, etag?: string) => {
    await request(path, {
      method: "PUT",
      headers: { "content-type": type, ...(etag && { "if-match": etag }) },
      body: Buffer.from(bytes)
    })

    return true
  }

  const image = (hash: string, preview = false) => "images/" + hash + (preview ? "/preview" : "")

  function pictures(preview: boolean) {
    const has = async (hash: string) => Boolean(await request(image(hash, preview), { method: "HEAD" }))

    return {
      has,
      read: (hash: string, length?: number) => readImage(image(hash, preview), length),
      async write(hash: string, bytes: Uint8Array) {
        if (!(await has(hash))) {
          await put(image(hash, preview), bytes, preview ? "image/webp" : "image/png")
        }
      }
    }
  }

  const blobs: ImageStore = {
    name,
    ...pictures(false),
    previews: pictures(true),
    async inventory() {
      const limit = 50000
      const items = await list("images", limit + 1)

      if (items.length > limit) {
        return null
      }

      const known = new Set(items)

      return (hash) => known.has(hash)
    },
    async promote(hash, encode, source) {
      const path = image(hash)
      const current = source ? null : await request(path)
      const png = source ?? (await current?.bytes())

      if (!png || isWebp(png)) {
        return
      }

      const bytes = await encode(png)

      if (!current || bytes !== png) {
        await put(path, bytes, pictureType(bytes), current?.headers.get("etag") ?? undefined)
      }
    }
  }

  async function openRun(id = run) {
    const path = runPath(id) + "/results"
    const response = await request(path)

    if (!response) {
      return null
    }

    const { head, slices } = await readRunStream(response.body)
    let first = true

    async function* read() {
      const batch = first ? slices : (await readRunStream((await get(path)).body)).slices
      first = false
      yield* batch
    }

    return openSlices({
      head,
      ...readsAll(read, head),
      countSettledIssues: () => Number(response.headers.get("x-refracto-settled-issues"))
    })
  }

  async function unavailable(): Promise<never> {
    throw new Error("Use the dashboard to browse or review saved runs.")
  }

  const records: RunStore = {
    name,
    openRun,
    openRuns: unavailable,
    updateRun: unavailable,
    async loadRun(id) {
      const saved = await openRun(id)

      return saved && joinRun(saved)
    },
    async saveRun(record, slices) {
      runPath(record.id)
      await request("runs", {
        method: "POST",
        headers: { "content-type": runType },
        body: runStream(
          record,
          slices ?? [{ ...record, results: record.results.toSorted((a, b) => (a.key < b.key ? -1 : 1)) }]
        )
      })
    },
    started: {
      async load(id): Promise<StartedRun | null> {
        const response = await request(runPath(id) + "/progress")

        return response ? response.json() : null
      },
      async save(progress) {
        await request(runPath(progress.id) + "/progress", { method: "PUT", ...json(progress) })
      },
      listIds: unavailable
    }
  }

  return (config: ResolvedConfig): ResolvedConfig => ({
    ...config,
    blobs,
    records: { ...baselines, ...records },
    storybooks: uploadBuild(
      {
        name,
        listAssets: () => list("storybook/assets"),
        putAsset: (hash, bytes, file) => put("storybook/assets/" + hash, bytes, contentTypeOf(file)),
        putManifest: (id, bytes) => put(runPath(id) + "/storybook", bytes, "application/json"),
        has: async (id) => Boolean(await request(runPath(id) + "/storybook", { method: "HEAD" }))
      },
      process.env.FORK_STORYBOOKS === "true",
      async (number, runId) => {
        const response = await request("pull-requests/" + number + "/storybook", { method: "PUT", ...json({ runId }) })

        if (response?.status === 202) {
          return "superseded"
        }
      }
    )
  })
}

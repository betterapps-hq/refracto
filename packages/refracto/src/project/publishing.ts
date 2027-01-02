import { z } from "zod"
import { RunAlreadyExists, runsIn } from "../adapters/objectStorage.ts"
import { publishPreview } from "../adapters/previewRetention.ts"
import { projectFiles, type ProjectPlace } from "../adapters/projectObjects.ts"
import { ASSETS, manifestKey } from "../adapters/storybookKeys.ts"
import type { DeletableObjects } from "../contracts/objectStore.ts"
import type { RepositoryHost } from "../contracts/repositoryHost.ts"
import { hashBytes } from "../hash.ts"
import { pictureType } from "../pngSize.ts"
import { findWorkflowRun } from "../workflowRunId.ts"
import { progressSchema, publishedRun } from "./partSchema.ts"
import { receiveStorybook, saveAsset, saveManifest } from "./receiveStorybook.ts"
import { InvalidRun, readRunStream, runStream, runType } from "./runStream.ts"
import { baselineSnapshot } from "./storedBaselines.ts"

interface Target extends ProjectPlace {
  repository: string
  repositoryId: string
  folder: string
}

const headers = { "cache-control": "no-store" }
const reply = (status: number) => new Response(null, { status, headers })
const json = <Data>(data: Data) => Response.json(data, { headers })
const imagePath = /^images\/([a-f0-9]{64})(\/preview)?$/
const assetPath = /^storybook\/assets\/([a-f0-9]{64})$/
const previewPath = /^pull-requests\/([1-9]\d*)\/storybook$/
const runPath = /^runs\/([^/]+)\/(progress|results|storybook)$/
export const hash = z.string().regex(/^[a-f0-9]{64}$/)
export const previewSelection = z.object({ runId: z.string() })
export const page = z.object({ limit: z.coerce.number().int().min(1).max(1000).default(1000), after: hash.optional() })

/** Only the dashboard derives object names, indexes and write conditions from authenticated resources. */
export function publishing(
  address: string,
  objects: DeletableObjects,
  find: (id: string | null) => Promise<Target | null>,
  farmAddress: string | undefined,
  verify: RepositoryHost["checkProof"]
) {
  return async (request: Request): Promise<Response | null> => {
    const url = new URL(request.url)
    const route = /^\/api\/(?:projects\/([a-z0-9]{1,20})\/)?(.+)$/.exec(url.pathname)
    const path = route?.[2]

    if (!path) {
      return null
    }

    const id = route?.[1] ?? null
    const token = request.headers.get("authorization")?.match(/^Bearer ([^ ]+)$/)?.[1]
    const { method } = request
    const type = request.headers.get("content-type")?.split(";")[0]

    const production =
      path === "storybook" ||
      (path.startsWith("storybook/assets/") && token?.startsWith("rfp_")) ||
      (path === "storybook/sessions" && token?.startsWith("rfu_"))

    const creating = path === "runs" && method === "POST" && type === runType
    const run = runPath.exec(path)
    const image = imagePath.exec(path)
    const asset = assetPath.exec(path)?.[1]
    const preview = previewPath.exec(path)?.[1]

    if (
      !production &&
      !creating &&
      !run &&
      !image &&
      !asset &&
      !preview &&
      !["capture-config", "baselines", "images", "storybook/assets"].includes(path)
    ) {
      return null
    }

    if (!token || url.origin !== new URL(address).origin) {
      return reply(401)
    }

    if (production) {
      const place = id && (await find(id))

      if (!place || place.project !== id) {
        return reply(403)
      }

      return receiveStorybook(request, token, projectFiles(objects, place))
    }

    const capture = path === "capture-config" || path === "baselines" || (image && !image[2] && method === "GET")

    if (capture && method !== "GET") {
      return reply(405)
    }

    const audience = url.origin + (id ? "/projects/" + id : "")
    const who = await verify(token, audience, capture ? "capture" : "publish").catch(() => null)

    if (!who) {
      return reply(403)
    }

    const project = await find(id)
    const params = url.searchParams

    if (
      !project ||
      (id && project.project !== id) ||
      project.repository.toLowerCase() !== who.path.toLowerCase() ||
      project.repositoryId !== who.id ||
      params.get("folder") !== (project.folder === "." ? "" : project.folder)
    ) {
      return reply(403)
    }

    const files = projectFiles(objects, project)

    if (path === "capture-config") {
      return json({ organization: project.organization, project: project.project, address: farmAddress ?? null })
    }

    if (path === "baselines") {
      const branch = params.get("branch")

      return branch ? json((await baselineSnapshot(files, branch)).items) : reply(400)
    }

    if (path === "images" || path === "storybook/assets") {
      if (method !== "GET") {
        return reply(405)
      }

      const parsed = page.safeParse(Object.fromEntries(params))

      if (!parsed.success) {
        return reply(400)
      }

      const { limit, after } = parsed.data
      const prefix = path === "images" ? "images/" : ASSETS
      const suffix = path === "images" ? ".png" : ""
      const items = await files.list(prefix, limit, after ? prefix + after + suffix : undefined)

      return json(items.map(({ key }) => key.slice(prefix.length, key.length - suffix.length)))
    }

    if (image?.[1]) {
      return serveImage(files, request, image[1], Boolean(image[2]))
    }

    if (asset) {
      if (method !== "PUT") {
        return reply(405)
      }

      return saveAsset(request, files, asset)
    }

    if (preview) {
      if (method !== "PUT") {
        return reply(405)
      }

      const body = previewSelection.safeParse(await request.json().catch(() => null))

      if (!Number.isSafeInteger(Number(preview)) || !body.success || findWorkflowRun(body.data.runId) === null) {
        return reply(400)
      }

      const { runId } = body.data

      if (!(await files.has(manifestKey(runId)))) {
        return reply(409)
      }

      return reply((await publishPreview(files, Number(preview), runId)) === "superseded" ? 202 : 204)
    }

    const records = runsIn(files, undefined, { createOnly: true })

    if (creating) {
      try {
        const { head, slices } = await readRunStream(request.body, (row) => publishedRun.safeParse(row).success)

        if (findWorkflowRun(head.id) === null) {
          return reply(400)
        }

        if (await records.openRun(head.id)) {
          return reply(409)
        }

        await records.saveRun(head, slices)

        return new Response(null, { status: 201, headers: { ...headers, location: url.pathname + "/" + head.id } })
      } catch (error) {
        if (error instanceof InvalidRun || error instanceof SyntaxError) {
          return reply(400)
        }

        if (error instanceof RunAlreadyExists) {
          return reply(409)
        }

        throw error
      }
    }

    const runId = run?.[1]

    if (!runId || findWorkflowRun(runId) === null) {
      return reply(400)
    }

    if (run[2] === "results" && method === "GET") {
      const saved = await records.openRun(runId)

      return saved
        ? new Response(runStream(saved.saved.head, saved.saved.read()), {
            headers: {
              ...headers,
              "content-type": runType,
              "x-refracto-settled-issues": String(saved.saved.countSettledIssues())
            }
          })
        : reply(404)
    }

    if (run[2] === "progress") {
      if (method === "GET") {
        const progress = await records.started.load(runId)

        return progress ? json(progress) : reply(404)
      }

      if (method === "PUT") {
        const parsed = progressSchema.safeParse(await request.json().catch(() => null))

        if (!parsed.success || parsed.data.id !== runId) {
          return reply(400)
        }

        await records.started.save(parsed.data)

        return reply(204)
      }
    }

    if (run[2] === "storybook") {
      const key = manifestKey(runId)

      if (method === "HEAD") {
        return reply((await files.has(key)) ? 200 : 404)
      }

      if (method === "PUT") {
        return saveManifest(request, files, runId)
      }
    }

    return reply(405)
  }
}

async function serveImage(files: DeletableObjects, request: Request, id: string, preview: boolean) {
  const key = preview ? "previews/" + id + ".webp" : "images/" + id + ".png"
  const { method } = request

  if (method === "HEAD") {
    return reply((await files.has(key)) ? 200 : 404)
  }

  if (method === "GET") {
    const length = new URL(request.url).searchParams.get("length")

    const size = z.coerce
      .number()
      .int()
      .positive()
      .max(1024 * 1024)
      .optional()
      .safeParse(length ?? undefined)

    if (!size.success) {
      return reply(400)
    }

    const item = await files.read(key, size.data)

    return item
      ? new Response(Buffer.from(item.bytes), {
          headers: {
            ...headers,
            etag: JSON.stringify(item.version),
            "content-type": preview ? "image/webp" : pictureType(item.bytes)
          }
        })
      : reply(404)
  }

  if (method !== "PUT") {
    return reply(405)
  }

  const bytes = await request.bytes()
  const type = preview ? "image/webp" : pictureType(bytes)
  const match = request.headers.get("if-match")
  const version = match && /^"([^"]+)"$/.exec(match)?.[1]

  if (match !== null && (!version || preview || type !== "image/webp")) {
    return reply(400)
  }

  if (!preview && type === "image/png" && hashBytes(bytes) !== id) {
    return reply(400)
  }

  const saved = await files.write(key, bytes, {
    contentType: type,
    isImmutable: true,
    ...(version ? { replaces: version } : { createOnly: true })
  })

  if (version) {
    return reply(saved ? 204 : 412)
  }

  return reply(saved ? 201 : 204)
}

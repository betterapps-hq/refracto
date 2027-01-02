import { z } from "zod"
import { ASSETS, manifestKey } from "../adapters/storybookKeys.ts"
import { issueUpload, uploadSession } from "../adapters/uploadAccess.ts"
import type { ObjectStore } from "../contracts/objectStore.ts"
import { assetContentType } from "../engine/contentTypes.ts"
import { hashBytes } from "../hash.ts"

export const manifest = z.record(z.string(), z.string().regex(/^[a-f0-9]{64}$/))
const empty = (status: number) => new Response(null, { status })
const headers = { "cache-control": "no-store" }

/** Production publishing can add assets and replace only this project's production manifest. */
export async function receiveStorybook(request: Request, token: string, files: ObjectStore) {
  const path = new URL(request.url).pathname.split("/storybook").at(-1)
  const asset = /^\/assets\/([a-f0-9]{64})$/.exec(path ?? "")?.[1]
  const post = request.method === "POST"

  if (post && path === "/sessions") {
    const session = await issueUpload(files, token)

    return session ? Response.json(session, { status: 201, headers }) : empty(403)
  }

  const session = await uploadSession(files, token)

  if (!session) {
    return empty(403)
  }

  if (request.method === "PUT" && asset) {
    return saveAsset(request, files, asset)
  }

  return request.method === "PUT" && path === ""
    ? saveManifest(request, files, "production", session.version)
    : empty(405)
}

export async function saveAsset(request: Request, files: ObjectStore, hash: string) {
  const bytes = await request.bytes()

  if (hash !== hashBytes(bytes)) {
    return empty(400)
  }

  const saved = await files.write(ASSETS + hash, bytes, {
    contentType: assetContentType(request.headers.get("content-type")),
    createOnly: true,
    isImmutable: true
  })

  return empty(saved ? 201 : 204)
}

export async function saveManifest(request: Request, files: ObjectStore, id: string, version?: string) {
  const parsed = manifest.safeParse(await request.json().catch(() => null))
  const production = id === "production"

  if (
    !parsed.success ||
    !parsed.data["index.html"] ||
    (production && (!parsed.data["iframe.html"] || !parsed.data["index.json"]))
  ) {
    return empty(400)
  }

  const assets = new Set((await files.list(ASSETS, Number.MAX_SAFE_INTEGER)).map(({ key }) => key))

  if (Object.values(parsed.data).some((hash) => !assets.has(ASSETS + hash))) {
    return empty(400)
  }

  const saved = await files.write(manifestKey(id), new TextEncoder().encode(JSON.stringify(parsed.data)), {
    contentType: "application/json",
    ...(version ? { replaces: version } : { createOnly: true })
  })

  if (!saved) {
    return empty(production ? 409 : 204)
  }

  return empty(201)
}

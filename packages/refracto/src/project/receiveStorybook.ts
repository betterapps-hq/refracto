import { z } from "zod"
import { ASSETS, manifestKey } from "../adapters/storybookKeys.ts"
import { issueUpload, uploadSession } from "../adapters/uploadAccess.ts"
import type { ObjectStore } from "../contracts/objectStore.ts"
import { hashBytes } from "../hash.ts"

const manifest = z.record(z.string(), z.string().regex(/^[a-f0-9]{64}$/))
const empty = (status: number) => new Response(null, { status })
const headers = { "cache-control": "no-store" }

/** Production publishing can add assets and replace only this project's production manifest. */
export async function receiveStorybook(request: Request, token: string, files: ObjectStore) {
  const key = new URL(request.url).searchParams.get("key")
  const post = request.method === "POST"

  if (post && key === "session") {
    const session = await issueUpload(files, token)

    return session ? Response.json(session, { headers }) : empty(403)
  }

  const session = await uploadSession(files, token)

  if (!session) {
    return empty(403)
  }

  if (request.method === "PUT" && key?.startsWith(ASSETS)) {
    const bytes = await request.bytes()

    if (key !== ASSETS + hashBytes(bytes)) {
      return empty(400)
    }

    await files.write(key, bytes, { contentType: "application/octet-stream", createOnly: true })

    return empty(204)
  }

  if (request.method === "PUT" && key === manifestKey("production")) {
    const parsed = manifest.safeParse(await request.json().catch(() => null))

    if (!parsed.success || !parsed.data["index.html"] || !parsed.data["iframe.html"] || !parsed.data["index.json"]) {
      return empty(400)
    }

    const assets = new Set((await files.list(ASSETS, Number.MAX_SAFE_INTEGER)).map(({ key }) => key))

    if (Object.values(parsed.data).some((hash) => !assets.has(ASSETS + hash))) {
      return empty(400)
    }

    const saved = await files.write(key, new TextEncoder().encode(JSON.stringify(parsed.data)), {
      contentType: "application/json",
      ...(session.version ? { replaces: session.version } : { createOnly: true })
    })

    return empty(saved ? 201 : 409)
  }

  return empty(403)
}

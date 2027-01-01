import { randomBytes } from "node:crypto"
import type { ObjectStore } from "../contracts/objectStore.ts"
import { hashBytes } from "../hash.ts"
import { manifestKey } from "./storybookKeys.ts"

const tokenKey = "access/upload"
const lifetime = 30 * 60 * 1000
const keyFor = (value: string) => "access/uploads/" + hashBytes(value)
const json = { contentType: "application/json" }
const secret = () => randomBytes(32).toString("hex")

const tokenDigest = async (objects: ObjectStore) =>
  new TextDecoder().decode((await objects.read(tokenKey))?.bytes ?? new Uint8Array())

export async function hasUploadToken(objects: ObjectStore) {
  return Boolean((await objects.read(tokenKey))?.bytes.length)
}

/** Save only a digest. Creating another token requires revoking the current one. */
export async function changeToken(objects: ObjectStore, revoke: boolean) {
  const previous = await objects.read(tokenKey)

  if (!revoke && previous?.bytes.length) {
    return null
  }

  const token = revoke ? "" : "rfu_" + secret()

  const saved = await objects.write(tokenKey, new TextEncoder().encode(token ? hashBytes(token) : ""), {
    contentType: "text/plain",
    ...(previous ? { replaces: previous.version } : { createOnly: true })
  })

  return saved ? { token } : null
}

export async function issueUpload(objects: ObjectStore, token?: string) {
  const digest = token && hashBytes(token)

  if (token !== undefined && (!/^rfu_[a-f0-9]{64}$/.test(token) || (await tokenDigest(objects)) !== digest)) {
    return null
  }

  const key = "rfp_" + secret()
  const previous = await objects.read(manifestKey("production"), 1)
  const session = { version: previous?.version, digest, startedAt: new Date().toISOString() }

  const saved = await objects.write(keyFor(key), new TextEncoder().encode(JSON.stringify(session)), {
    ...json,
    createOnly: true
  })

  return saved ? { key } : null
}

export async function uploadSession(objects: ObjectStore, key: string) {
  if (!/^rfp_[a-f0-9]{64}$/.test(key)) {
    return null
  }

  const found = await objects.read(keyFor(key))

  if (!found) {
    return null
  }

  const session: { version?: string; startedAt: string; digest?: string } = JSON.parse(
    new TextDecoder().decode(found.bytes)
  )

  if (
    Date.now() - Date.parse(session.startedAt) >= lifetime ||
    (session.digest && (await tokenDigest(objects)) !== session.digest)
  ) {
    return null
  }

  return session
}

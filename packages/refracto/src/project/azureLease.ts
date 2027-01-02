import { z } from "zod"
import type { ObjectStore } from "../contracts/objectStore.ts"

const duration = 30_000
const lease = z.object({ owner: z.uuid(), until: z.number() })

/** One writer per pull request, including dashboard approvals and redeliveries. */
export async function withAzureLease<T>(objects: ObjectStore, number: number, work: (check: () => void) => Promise<T>) {
  const key = "azure-delivery/" + number
  const owner = crypto.randomUUID()
  let until = 0

  async function read() {
    const item = await objects.read(key)

    return item && { ...lease.parse(JSON.parse(new TextDecoder().decode(item.bytes))), version: item.version }
  }

  async function write(expires: number, version?: string) {
    return objects.write(key, new TextEncoder().encode(JSON.stringify({ owner, until: expires })), {
      contentType: "application/json",
      ...(version === undefined ? { createOnly: true } : { replaces: version })
    })
  }

  for (let attempt = 0; ; attempt++) {
    const previous = await read()
    until = Date.now() + duration

    if ((!previous || previous.until <= Date.now()) && (await write(until, previous?.version))) {
      break
    }

    if (attempt === 4) {
      throw new Error("An Azure review update is in progress. Retry this delivery.")
    }

    await new Promise((resolve) => setTimeout(resolve, 250 * 2 ** attempt))
  }

  function check() {
    if (Date.now() >= until) {
      throw new Error("The Azure review lock expired. Retry this delivery.")
    }
  }

  async function renew() {
    const current = await read()
    check()
    const next = Date.now() + duration

    if (current?.owner !== owner || !(await write(next, current.version))) {
      until = 0

      return
    }

    until = next
  }

  let renewing: Promise<void> | undefined

  const timer = setInterval(() => {
    if (!renewing && until > Date.now()) {
      renewing = renew()
        .catch(() => {
          until = 0
        })
        .finally(() => {
          renewing = undefined
        })
    }
  }, duration / 3)

  try {
    const result = await work(check)
    check()

    return result
  } finally {
    clearInterval(timer)
    await renewing
    const latest = await read()

    if (latest?.owner === owner) {
      await write(0, latest.version)
    }
  }
}

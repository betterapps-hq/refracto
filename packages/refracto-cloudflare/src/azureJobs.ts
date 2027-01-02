import type { DeletableObjects } from "@better-apps/refracto/contracts/objectStore"
import { z } from "zod"
import type { DoLater } from "./projectLists.ts"

const pending = "azure-pending/"

const job = z.object({
  project: z.string().regex(/^[a-z0-9]{1,20}$/),
  build: z.int().positive(),
  attempt: z.int().nonnegative(),
  retryAt: z.number()
})

const json = { contentType: "application/json" }
const encode = (value: z.infer<typeof job>) => new TextEncoder().encode(JSON.stringify(value))

/** Private bucket entries outlive HTTP requests. A scheduled invocation can resume after a disconnect or restart. */
export function azureJobs(objects: DeletableObjects, processBuild: (project: string, build: number) => Promise<void>) {
  async function execute(key: string, claim: z.infer<typeof job>) {
    const { project, build, attempt } = claim

    try {
      await processBuild(project, build)
    } catch {
      console.error("Azure review delivery failed", { project, build, attempt })

      if (attempt < 8) {
        return
      }

      // Keep exhausted jobs for diagnosis without letting one broken artifact block later deliveries.
      await objects.write(key.replace(pending, "azure-failed/"), encode(claim), { ...json, createOnly: true })
    }

    await objects.delete([key])
  }

  async function retry(key: string) {
    const item = await objects.read(key)

    if (!item) {
      return
    }

    const current = job.parse(JSON.parse(new TextDecoder().decode(item.bytes)))

    if (current.retryAt > Date.now()) {
      return
    }

    const attempt = current.attempt + 1
    const delay = Math.min(30_000 * 2 ** (attempt - 1), 15 * 60_000)
    const claim = { ...current, attempt, retryAt: Date.now() + delay }

    if (await objects.write(key, encode(claim), { ...json, replaces: item.version })) {
      await execute(key, claim)
    }
  }

  return {
    async enqueue(project: string, build: number, doLater: DoLater) {
      const key = pending + Date.now() + "-" + crypto.randomUUID()
      // Claim the first attempt in the same write that makes the event durable.
      const first = { project, build, attempt: 1, retryAt: Date.now() + 30_000 }

      const saved = await objects.write(key, encode(first), {
        ...json,
        createOnly: true
      })

      if (!saved) {
        throw new Error("Unable to save the Azure build notification.")
      }

      doLater(execute(key, first))
    },
    async resume(this: void) {
      let after: string | undefined

      for (;;) {
        const page = await objects.list(pending, 100, after)

        for (const { key } of page) {
          await retry(key)
          after = key
        }

        if (page.length < 100) {
          return
        }
      }
    }
  }
}

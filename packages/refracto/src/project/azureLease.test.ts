import { afterEach, expect, it, vi } from "vite-plus/test"
import { memoryObjects } from "../fixtures/memoryObjects.ts"
import { withAzureLease } from "./azureLease.ts"

afterEach(() => {
  vi.useRealTimers()
})

it("renews during long imports and releases the PR immediately on completion", async () => {
  vi.useFakeTimers()
  const objects = memoryObjects()
  await withAzureLease(objects, 7, async () => {
    await vi.advanceTimersByTimeAsync(65_000)
    const other = withAzureLease(objects, 7, async () => "overlap")
    await Promise.all([expect(other).rejects.toThrow("in progress"), vi.advanceTimersByTimeAsync(4_000)])
  })
  expect(await withAzureLease(objects, 7, async () => "published")).toBe("published")
  expect(vi.getTimerCount()).toBe(0)
})

it("recovers a canceled import after 30 seconds and prevents the old owner from releasing its successor", async () => {
  vi.useFakeTimers()
  const objects = memoryObjects()
  const key = "azure-delivery/7"

  async function claim() {
    const bytes = new TextEncoder().encode(JSON.stringify({ owner: crypto.randomUUID(), until: Date.now() + 30_000 }))
    await objects.write(key, bytes, { contentType: "application/json" })

    return bytes
  }

  await claim()
  vi.setSystemTime(Date.now() + 30_001)
  let successor: Uint8Array | undefined
  await expect(
    withAzureLease(objects, 7, async (check) => {
      successor = await claim()
      await vi.advanceTimersByTimeAsync(11_000)
      check()
    })
  ).rejects.toThrow("expired")
  expect((await objects.read(key))?.bytes).toEqual(successor)
})

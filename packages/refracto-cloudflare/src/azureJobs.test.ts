import { afterEach, expect, it, vi } from "vite-plus/test"
import { azureJobs } from "./azureJobs.ts"
import { memoryBucket } from "./fixtures/memoryBucket.ts"
import { r2Binding } from "./r2Binding.ts"

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

it("saves the job before acknowledging and recovers an interrupted delivery on another Worker", async () => {
  vi.useFakeTimers()
  const bucket = memoryBucket()
  const objects = r2Binding(bucket)
  const started = Promise.withResolvers<void>()
  const interrupted = Promise.withResolvers<void>()

  const first = azureJobs(objects, async () => {
    started.resolve()
    await interrupted.promise
  })

  const background: Promise<void>[] = []
  await first.enqueue("shop", 42, (work) => background.push(work))
  await started.promise
  const deliver = vi.fn<(project: string, build: number) => Promise<void>>().mockResolvedValue(undefined)
  const second = azureJobs(r2Binding(bucket), deliver)
  await second.resume()
  expect(deliver).not.toHaveBeenCalled()
  vi.setSystemTime(Date.now() + 31_000)
  await Promise.all([second.resume(), second.resume()])
  expect(deliver).toHaveBeenCalledExactlyOnceWith("shop", 42)
  interrupted.resolve()
  await Promise.all(background)
  expect(await objects.list("azure-pending/", 1)).toEqual([])
})

it("keeps retrying failures without starving a later job and isolates exhausted deliveries", async () => {
  vi.useFakeTimers()
  vi.spyOn(console, "error").mockImplementation(() => undefined)
  const objects = r2Binding(memoryBucket())
  const completed: number[] = []

  const jobs = azureJobs(objects, async (_, build) => {
    if (build === 1) {
      throw new Error("broken archive")
    }

    completed.push(build)
  })

  const background: Promise<void>[] = []

  for (const build of [1, 2]) {
    await jobs.enqueue("shop", build, (work) => background.push(work))
  }

  await Promise.all(background)
  expect(completed).toEqual([2])

  for (let attempt = 1; attempt < 8; attempt++) {
    vi.setSystemTime(Date.now() + 900_000)
    await jobs.resume()
  }

  expect(await objects.list("azure-pending/", 1)).toEqual([])
  expect(await objects.list("azure-failed/", 2)).toHaveLength(1)
})

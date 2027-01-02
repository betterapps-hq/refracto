import { writeFile } from "node:fs/promises"
import path from "node:path"
import { expect, it, vi, onTestFinished } from "vite-plus/test"
import { runsIn } from "../adapters/objectStorage.ts"
import { manifestKey } from "../adapters/storybookKeys.ts"
import { issueUpload } from "../adapters/uploadAccess.ts"
import { memoryObjects } from "../fixtures/memoryObjects.ts"
import { createTemporaryFolder } from "../fixtures/temporaryFolder.ts"
import { publishStorybook } from "./publishStorybook.ts"
import { receiveStorybook } from "./receiveStorybook.ts"

it("replaces one production site without a farm or a run and rejects stale publishes", async () => {
  const site = await createTemporaryFolder()
  const objects = memoryObjects()
  const write = vi.spyOn(objects, "write")
  const address = "https://review.example.com/projects/fake"
  onTestFinished(() => {
    vi.unstubAllGlobals()
  })
  vi.stubGlobal("fetch", async (input: URL, init: RequestInit) => {
    const request = new Request(input, init)

    return receiveStorybook(request, request.headers.get("authorization")!.slice(7), objects)
  })

  const publish = (key: string) => publishStorybook(address, key, site, () => undefined)
  const current = () => objects.read(manifestKey("production"))
  await writeFile(path.join(site, "index.json"), "{}")
  await writeFile(path.join(site, "iframe.html"), "<html></html>")
  const index = path.join(site, "index.html")
  await writeFile(index, "first")
  const link = { url: `${address}/storybooks/production/` }
  expect(await publish((await issueUpload(objects))!.key)).toEqual(link)
  expect(write).toHaveBeenCalledWith(
    expect.stringContaining("storybook-assets/"),
    expect.anything(),
    expect.objectContaining({ contentType: "text/html; charset=utf-8", isImmutable: true })
  )
  const first = await current()
  const stale = await issueUpload(objects)
  await writeFile(index, "second")
  expect(await publish((await issueUpload(objects))!.key)).toEqual(link)
  const second = await current()
  expect(second?.bytes).not.toEqual(first?.bytes)
  await writeFile(index, "stale")
  await expect(publish(stale!.key)).rejects.toThrow("Someone else published")
  expect(await current()).toEqual(second)
  expect(await runsIn(objects).loadRun()).toBeNull()
})

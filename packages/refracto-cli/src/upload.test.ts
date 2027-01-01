import { afterEach, expect, it, vi } from "vite-plus/test"
import { beginUpload } from "./upload.ts"

afterEach(() => vi.unstubAllGlobals())

it("never sends the project token to a dashboard selected only by checked-in configuration", async () => {
  const send = vi.fn<typeof fetch>()
  vi.stubGlobal("fetch", send)
  const base = "https://review.example.org"
  await expect(beginUpload(base + "/projects/shop", "https://app.refracto.dev", "secret")).rejects.toMatchObject({
    code: "invalidOption"
  })
  expect(send).not.toHaveBeenCalled()
  const key = "rfp_" + "a".repeat(64)
  send.mockResolvedValue(Response.json({ key }))
  expect(await beginUpload(base + "/projects/shop", base, "secret")).toEqual({ key })
  expect(send).toHaveBeenCalledWith(base + "/projects/shop/api/uploads?key=session", {
    method: "POST",
    redirect: "error",
    headers: { authorization: "Bearer secret" }
  })
})

import { writeFile } from "node:fs/promises"
import path from "node:path"
import { imagesIn, runsIn } from "@better-apps/refracto/adapters/objectStorage"
import { projectFiles } from "@better-apps/refracto/adapters/projectObjects"
import { changeToken, issueUpload, uploadSession } from "@better-apps/refracto/adapters/uploadAccess"
import { createResult, createRun } from "@better-apps/refracto/fixtures/results"
import { createTemporaryFolder } from "@better-apps/refracto/fixtures/temporaryFolder"
import { hashBytes } from "@better-apps/refracto/hash"
import { publishing } from "@better-apps/refracto/project/publishing"
import { storedBaselines, baselineImages } from "@better-apps/refracto/project/storedBaselines"
import { afterEach, expect, it, vi } from "vite-plus/test"
import { contractFor } from "../../refracto/src/fixtures/openApi.ts"
import { loadConfig } from "../../refracto/src/project/config.ts"
import { dashboardPublisher } from "../../refracto/src/project/dashboardPublisher.ts"
import { memoryBucket } from "./fixtures/memoryBucket.ts"
import { r2Binding } from "./r2Binding.ts"
import { storybooksIn } from "./storybooksIn.ts"

const target = {
  organization: "team",
  project: "shop",
  repository: "ada/shop",
  repositoryId: "74",
  folder: "apps/shop"
}

const checkDashboard = contractFor("dashboard")
const api = "https://app.example/api/projects/shop"
const address = "https://app.example/projects/shop"
const run = "2026-12-01T10-15-20-123-1Z"
const publisher = { host: "github.com", path: "ada/shop", id: "74" }

function connect() {
  const raw = memoryBucket()
  const bucket = r2Binding(raw)

  const answer = publishing(
    "https://app.example",
    bucket,
    async (id) => (id === "shop" ? target : null),
    undefined,
    async (token, audience) => (token === "valid" && audience === address ? publisher : null)
  )

  return { answer, raw, objects: projectFiles(bucket, target) }
}

afterEach(() => vi.unstubAllGlobals())

it("publishes and reopens a run, images and Storybook using only a GitHub proof", async () => {
  const { answer, raw, objects } = connect()
  vi.stubGlobal("fetch", async (url: URL, init: RequestInit) => {
    expect(url.pathname.startsWith("/api/projects/shop/")).toBe(true)
    expect(url.searchParams.has("key")).toBe(false)
    expect(url.searchParams.has("options")).toBe(false)
    expect(init.redirect).toBe("error")

    const request = new Request(url, init)
    const response = (await answer(request)) ?? new Response(null, { status: 404 })
    checkDashboard(request, response)

    return response
  })
  const folder = await createTemporaryFolder()
  await writeFile(path.join(folder, "package.json"), '{"name":"shop"}')
  await writeFile(path.join(folder, "index.html"), "<h1>Hello</h1>")
  const script = "export const message = " + JSON.stringify("hello".repeat(500))
  await writeFile(path.join(folder, "main.js"), script)
  const config = await loadConfig(folder)
  config.records.publishReview = async () => true
  const remote = dashboardPublisher(address, target.folder, run, async () => "valid")(config)
  expect(remote.records.publishReview).toBeUndefined()
  const bytes = new Uint8Array([1, 2, 3])
  const hash = hashBytes(bytes)
  expect(await remote.records.openRun(run)).toBeNull()
  await remote.blobs.write(hash, bytes)
  expect(await imagesIn(objects).read(hash)).toEqual(bytes)
  expect(await remote.blobs.read(hash, 2)).toEqual(bytes.slice(0, 2))
  expect((await remote.blobs.inventory?.())?.(hash)).toBe(true)
  await remote.storybooks?.save(run, folder, 42)
  expect(await storybooksIn(objects).has(run)).toBe(true)
  const asset = "storybook-assets/" + hashBytes(script)
  const stored = await raw.get("team/shop/" + asset)
  expect(stored?.customMetadata).toEqual({ refracto: "gzip" })
  expect((await stored!.arrayBuffer()).byteLength).toBeLessThan(script.length)
  expect(new TextDecoder().decode((await objects.read(asset))?.bytes)).toBe(script)
  expect(await objects.has("published-storybooks/42/" + run)).toBe(true)

  const result = createResult({
    baseline: { image: hash, violations: {} },
    outcome: {
      status: "captured",
      content: null,
      visual: { status: "unchanged", image: hash, unstable: false },
      accessibility: { status: "checked", reused: false, strict: false, violations: [] }
    }
  })

  const record = {
    ...createRun([result]),
    id: run,
    pullRequest: { number: 42, title: "Shop", url: "https://github.com/ada/shop/pull/42" }
  }

  await remote.records.started?.save({ ...record, hasStopped: false, isUploadingStorybook: true })
  expect(await remote.records.started?.load(run)).toMatchObject({ id: run, isUploadingStorybook: true })
  await remote.records.saveRun(record)
  expect(await runsIn(objects).loadRun(run)).toMatchObject({ id: run, results: [{ storyId: "button--primary" }] })
  expect(await runsIn(objects).listIds(1, { pullRequest: 42 })).toEqual([run])
  expect(await runsIn(objects).listIds(1, { branch: "main" })).toEqual([run])
  expect(await remote.records.loadRun(run)).toMatchObject({ id: run, commit: "abc" })
  await expect(remote.records.saveRun({ ...record, commit: "rewrite" })).rejects.toThrow("409")
})

it("rejects incomplete streams and decisions from CI without creating a run", async () => {
  const { answer, objects } = connect()

  const send = (rows: unknown[]) =>
    answer(
      new Request(api + "/runs?folder=apps/shop", {
        method: "POST",
        headers: { authorization: "Bearer valid", "content-type": "application/x-ndjson" },
        body: rows.map((row) => JSON.stringify(row) + "\n").join("")
      })
    )

  const head = { ...createRun([]), id: run }
  expect((await send([head]))?.status).toBe(400)
  expect((await send([head, { count: 1 }]))?.status).toBe(400)
  expect((await send([{ ...head, review: { verdict: "approved" } }, { count: 0 }]))?.status).toBe(400)
  expect(await runsIn(objects).loadRun(run)).toBeNull()
})

it("rejects other repositories, project paths, folders and keys before storing anything", async () => {
  const bucket = r2Binding(memoryBucket())

  const answer = publishing(
    "https://app.example",
    bucket,
    async (id) => (id === "shop" ? target : null),
    undefined,
    async (token) => (token === "valid" ? publisher : { ...publisher, id: "75" })
  )

  const ask = async (token: string, resource: string, folder = target.folder, base = api) => {
    const url = new URL(base + "/" + resource)
    url.searchParams.set("folder", folder)

    return (
      await answer(
        new Request(url, { method: "PUT", headers: token ? { authorization: "Bearer " + token } : {}, body: "test" })
      )
    )?.status
  }

  const image = "images/" + hashBytes("test")
  expect(await ask("", image)).toBe(401)
  expect(await ask("other", image)).toBe(403)
  expect(await ask("valid", image, "apps/blog")).toBe(403)
  expect(await ask("valid", image, target.folder, "https://app.example/api/projects/other")).toBe(403)
  expect(await ask("valid", "images/" + hashBytes("another"))).toBe(400)
  expect(await ask("valid", "run-records/unrelated.json")).toBeUndefined()
  expect(await bucket.list("", 10)).toEqual([])
})

it("lets a capture job discover its farm without granting it publishing access", async () => {
  const bucket = r2Binding(memoryBucket())
  const farm = "https://farm.example"

  const answer = publishing(
    "https://app.example",
    bucket,
    async (id) => (id === "shop" ? target : null),
    farm,
    async (proof, audience, purpose) =>
      proof === "runner" && audience === address && purpose === "capture" ? publisher : null
  )

  const ask = (route: string, method = "GET") =>
    answer(
      new Request(api + "/" + route + "?folder=apps/shop", {
        method,
        headers: { authorization: "Bearer runner" }
      })
    )

  expect(await (await ask("capture-config"))?.json()).toEqual({ organization: "team", project: "shop", address: farm })
  expect((await ask("capture-config", "PUT"))?.status).toBe(405)
  expect((await ask("images/" + hashBytes("test"), "PUT"))?.status).toBe(403)
  expect((await ask("runs/" + run + "/results"))?.status).toBe(403)
  expect((await ask("baselines"))?.status).toBe(400)
  expect(await bucket.list("", 10)).toEqual([])
  const files = projectFiles(bucket, target)
  const scope = createRun([])
  const image = hashBytes("approved")
  await storedBaselines(files).updateBaselines(scope, [
    { key: "card--default/default@chrome", from: null, to: { image, violations: {} } }
  ])

  const baselines = await answer(
    new Request(api + "/baselines?folder=apps/shop&branch=feature%2Ftest", {
      headers: { authorization: "Bearer runner" }
    })
  )

  expect(await baselines?.json()).toMatchObject([{ entries: { "card--default/default@chrome": { image } } }])
})

it("separates public IDs, project tokens, Storybook uploads and trusted publishing", async () => {
  const bucket = r2Binding(memoryBucket())
  const objects = projectFiles(bucket, target)

  const answer = publishing(
    "https://app.example",
    bucket,
    async (id) => (id ? { ...target, project: id } : null),
    "https://farm.example",
    async () => null
  )

  const ask = async (token: string, key: string, method = "POST", body?: string, id = "shop") =>
    answer(
      new Request(`https://app.example/api/projects/${id}/${key}`, {
        method,
        headers: { authorization: "Bearer " + token },
        ...(body && { body })
      })
    )

  expect((await ask("shop", "storybook/sessions"))?.status).toBeUndefined()
  const created = await changeToken(objects, false)
  const token = created!.token
  expect(await changeToken(objects, false)).toBeNull()
  expect((await ask(token, "storybook/sessions", "POST", undefined, "other"))?.status).toBe(403)
  const response = await ask(token, "storybook/sessions")
  expect(response?.status).toBe(201)
  const { key } = await response!.json()
  expect((await ask(key, "baselines", "PUT", "bad"))?.status).toBe(405)
  expect((await ask(key, "runs/" + run + "/storybook", "PUT", "{}"))?.status).toBe(403)
  expect((await ask(key, "storybook/assets/" + hashBytes("test"), "PUT", "bad"))?.status).toBe(400)
  const asset = hashBytes("test")
  expect((await ask(key, "storybook/assets/" + asset, "PUT", "test"))?.status).toBe(201)
  expect(
    (
      await ask(
        key,
        "storybook",
        "PUT",
        JSON.stringify({ "index.html": asset, "iframe.html": asset, "index.json": asset })
      )
    )?.status
  ).toBe(201)
  expect((await ask(key, "runs/" + run + "/progress", "PUT", "{}"))?.status).toBe(403)
  expect(await runsIn(objects).loadRun()).toBeNull()
  await changeToken(objects, true)
  expect(await issueUpload(objects, token)).toBeNull()
  expect(await uploadSession(objects, key)).toBeNull()
  const personal = await issueUpload(objects)
  expect(await uploadSession(objects, personal!.key)).toBeTruthy()
})

it("isolates branch approvals, refuses stale updates and retains approved images", async () => {
  const { objects } = connect()
  const store = storedBaselines(objects)
  const scope = { ...createRun([]), branch: "main" }
  const key = "card--default/default@chrome"
  const base = { key, from: null, to: { image: hashBytes("first"), violations: {} } }
  await store.updateBaselines(scope, [base])
  const branch = { ...scope, branch: "feature" }
  expect((await store.loadBaselines(branch))?.entries[key]).toEqual(base.to)
  const change = { key, from: base.to, to: { image: hashBytes("second"), violations: {} } }
  await store.updateBaselines(branch, [change])
  expect((await store.loadBaselines(scope))?.entries[key]).toEqual(base.to)
  expect((await store.loadBaselines(branch))?.entries[key]).toEqual(change.to)
  await expect(store.updateBaselines(branch, [change])).rejects.toThrow("changed")
  expect(await baselineImages(objects)).toEqual(new Set([base.to.image, change.to.image]))
})

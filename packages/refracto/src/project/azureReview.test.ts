import { zipSync } from "fflate"
import { PNG } from "pngjs"
import { expect, it, vi, onTestFinished } from "vite-plus/test"
import { z } from "zod"
import { readAzureBuild } from "../adapters/azure/build.ts"
import { azurePullRequests } from "../adapters/azure/pullRequests.ts"
import { imagesIn, runsIn, watchRuns } from "../adapters/objectStorage.ts"
import { pack } from "../adapters/packedObjects.ts"
import { describeReview } from "../adapters/reviewComment.ts"
import { ASSETS, manifestKey } from "../adapters/storybookKeys.ts"
import { testPullRequests } from "../contract-tests/pullRequestsContract.ts"
import { memoryObjects } from "../fixtures/memoryObjects.ts"
import { memoryRecords } from "../fixtures/memoryRecords.ts"
import { createResult, createRun } from "../fixtures/results.ts"
import { hashBytes } from "../hash.ts"
import { handleReviewRequest } from "../review/handleRequest.ts"
import { createLocalSource } from "../review/local/createLocalSource.ts"
import { azureCapture } from "./azureCapture.ts"
import { azureDelivery } from "./azureDelivery.ts"
import { azureReview, azureReviewPublisher } from "./azureReview.ts"
import { storedBaselines } from "./storedBaselines.ts"

const project = {
  organization: "shop",
  project: "UI Library",
  repository: "web",
  publisherId: "service",
  pipeline: 6,
  readToken: async () => "test"
}

const statusSchema = z.object({
  context: z.object({ genre: z.literal("Refracto"), name: z.string() }),
  iterationId: z.literal(2),
  state: z.string(),
  targetUrl: z.url(),
  description: z.string()
})

const commentSchema = z.object({ content: z.string() })

function open(branch = "buttons", artifact?: { report: unknown; png: Buffer }) {
  const current = {
    iteration: 2,
    merge: "merge",
    pipeline: 6,
    latest: 15,
    success: true,
    downloads: 0,
    thread: "",
    target: ""
  }

  const statuses: Record<string, string> = {}
  const writes: string[] = []
  const comments: string[] = []
  const api = "https://dev.azure.com/shop/UI%20Library/_apis"
  const repo = api + "/git/repositories/web/pullRequests/7"

  vi.stubGlobal("fetch", async (input: string, init: RequestInit) => {
    const url = new URL(input)
    expect(init.redirect).toBe("manual")

    if (url.hostname === "example.artifacts.visualstudio.com" && artifact) {
      if (url.searchParams.get("subPath") === "/report.json") {
        return Response.json(artifact.report)
      }

      current.downloads += 1

      return new Response(new Uint8Array(artifact.png))
    }

    expect(url.searchParams.get("api-version")).toBe("7.1")
    expect(new Headers(init.headers).get("authorization")).toBe("Bearer test")
    const path = input.split("?")[0]
    const route = init.method + " " + path?.replace(repo, "pr").replace(api, "")
    const data: unknown = init.body ? JSON.parse(z.string().parse(init.body)) : null

    switch (route) {
      case "GET /build/builds/15/artifacts":
        return Response.json({
          name: "candidate",
          resource: {
            type: "PipelineArtifact",
            downloadUrl: "https://example.artifacts.visualstudio.com/content?format=zip"
          }
        })
      case "GET /build/builds":
        return Response.json({ value: [{ id: current.latest }] })
      case "GET /build/builds/15":
        return Response.json({
          id: 15,
          queueTime: "2027-01-02T00:00:00Z",
          definition: { id: current.pipeline },
          repository: { id: "web", type: "TfsGit" },
          reason: "pullRequest",
          sourceBranch: "refs/pull/7/merge",
          sourceVersion: "merge",
          status: "completed",
          result: current.success ? "succeeded" : "failed"
        })
      case "GET pr":
        return Response.json({
          status: "active",
          title: "Update button",
          targetRefName: "refs/heads/main",
          sourceRefName: "refs/heads/" + branch,
          lastMergeCommit: { commitId: current.merge },
          lastMergeSourceCommit: { commitId: "new" }
        })
      case "GET pr/iterations":
        return Response.json({
          value: [
            { id: current.iteration, sourceRefCommit: { commitId: "new" } },
            { id: 1, sourceRefCommit: { commitId: "old" } }
          ]
        })
      case "GET pr/threads":
        return Response.json({
          value: [
            { id: 18, comments: [{ id: 1, author: { id: "another" }, content: "<!-- refracto-review -->" }] },
            ...comments.map((content, i) => ({
              id: 20 + i,
              status: current.thread,
              comments: [{ id: 1, author: { id: "service" }, content }]
            }))
          ]
        })
      case "POST pr/threads": {
        const {
          comments: [comment]
        } = z.object({ comments: z.tuple([commentSchema]) }).parse(data)

        current.thread = z.object({ status: z.int() }).parse(data).status === 4 ? "closed" : "active"
        comments.push(comment.content)
        break
      }

      case "PATCH pr/threads/20":
        current.thread = z.object({ status: z.int() }).parse(data).status === 4 ? "closed" : "active"
        break
      case "PATCH pr/threads/20/comments/1":
        comments[0] = commentSchema.parse(data).content
        break
      case "POST pr/statuses": {
        const status = statusSchema.parse(data)
        current.target = status.targetUrl
        statuses[status.context.name] =
          (status.state === "succeeded" ? "success" : status.state) + ", " + status.description
        break
      }

      default:
        throw new Error("Unexpected Azure request: " + route)
    }

    writes.push(route)

    return Response.json({})
  })
  onTestFinished(() => {
    vi.unstubAllGlobals()
  })

  return {
    current,
    writes,
    comments,
    readComments: () => comments,
    readStatuses: () => statuses,
    pullRequests: azurePullRequests({ ...project, number: 7, iteration: 2, mergeCommit: "merge" })
  }
}

testPullRequests("Azure Repos", async (branch) => open(branch))

it("shows new stories without a baseline and keeps removals visible below the previews", async () => {
  const { pullRequests, comments } = open()
  const change = { branch: "buttons", commit: "new" }
  const story = { title: "Button", difference: null, unstable: false }

  const review = describeReview(
    { ...change, dashboardUrl: "https://example.org", id: "run", hasStorybook: true },
    {
      stories: 2,
      storiesToReview: 2,
      toReview: [
        {
          ...story,
          storyId: "button--save",
          name: "Save",
          reasons: ["new"],
          pictures: { before: null, after: "a".repeat(64), areas: [] }
        },
        { ...story, storyId: "button--cancel", name: "Cancel", reasons: ["removed"], pictures: null }
      ]
    }
  )

  await pullRequests.comment(change, review, { isOnlyUpdate: false })
  expect(comments[0]).toContain("No baseline")
  expect(comments[0]).not.toContain('alt="Before"')
  expect(comments[0]).toContain('alt="After"')
  expect(comments[0]).toContain("button--cancel")
  expect(comments[0]).toContain('alt="Removed"')
  expect(comments[0]).toContain('href="https://example.org/storybooks/run/"')

  review.link.url = "http://example.org"
  await expect(pullRequests.comment(change, review, { isOnlyUpdate: false })).rejects.toThrow("HTTPS")
})

it("refuses builds from another pipeline or a superseded merge", async () => {
  const { current } = open()
  current.pipeline = 9
  await expect(readAzureBuild(project, 15)).rejects.toThrow("different Azure pipeline")
  current.pipeline = 6
  current.merge = "another"
  await expect(readAzureBuild(project, 15)).rejects.toThrow("moved on")
})

it("ignores a late result even if a force push restores the same commit", async () => {
  const { current, writes, pullRequests } = open()
  current.iteration = 3
  await pullRequests.showStatus("new", {
    name: "review",
    state: "success",
    url: "https://example.org",
    description: "Accepted"
  })
  expect(writes).toEqual([])
})

it("publishes the saved verdict through the dashboard review route and updates its own thread", async () => {
  const { readStatuses, comments, writes } = open()
  const build = await readAzureBuild(project, 15)
  const records = { ...memoryRecords(), ...runsIn(memoryObjects()) }

  const run = {
    ...createRun([
      createResult({
        baseline: null,
        outcome: {
          status: "captured",
          content: null,
          visual: { status: "new", image: "new", previous: null, unstable: false },
          accessibility: { status: "checked", reused: false, strict: false, violations: [] }
        }
      })
    ]),
    branch: build.branch,
    commit: build.commit,
    pullRequest: { number: 7, title: "Update button", url: "https://dev.azure.com/shop" }
  }

  const publish = azureReviewPublisher(project, async (id) =>
    id === run.id
      ? {
          buildId: 15,
          number: 7,
          commit: build.commit,
          mergeCommit: build.mergeCommit,
          iteration: 2,
          dashboardUrl: "https://example.org",
          hasStorybook: true
        }
      : null
  )

  await azureReview(records, { ...build, hasStorybook: false }).started()
  expect(readStatuses()).toEqual({ review: "pending, Taking pictures" })
  expect(comments).toEqual([])
  const watched = watchRuns(records, (id) => publish(records, id))
  await watched.saveRun(run)

  const source = createLocalSource({
    project: run.project,
    projectDir: "",
    configFile: null,
    records: watched,
    blobs: imagesIn(memoryObjects()),
    readCheckout: async () => run,
    me: { name: "Reviewer", email: "person@example.org" },
    findStorybook: async () => ({ state: "ready", url: "/storybook" })
  })

  expect(readStatuses()).toEqual({ review: "pending, Refracto screenshots" })

  const response = await handleReviewRequest(
    source,
    new Request("https://example.org/api/runs/" + run.id + "/review", {
      method: "POST",
      body: JSON.stringify({ verdicts: { "button--primary": { default: "approved" } }, acceptedIssues: {}, note: "" })
    })
  )

  expect(response.status).toBe(200)
  expect(readStatuses()).toEqual({ review: "success, Refracto screenshots" })
  expect(comments).toHaveLength(1)
  expect(writes).toContain("PATCH pr/threads/20/comments/1")
})

it("imports the verified build, recomputes a forged unchanged verdict and keeps a single thread on retry", async () => {
  const png = (color: number) =>
    PNG.sync.write(
      Object.assign(new PNG({ width: 2, height: 2 }), {
        data: Buffer.from(Array.from({ length: 4 }, () => [color, 0, 0, 255]).flat())
      })
    )

  const original = png(0)
  const next = png(255)

  const report = createRun([
    createResult({
      baseline: null,
      isFlaky: true,
      outcome: {
        status: "captured",
        content: null,
        visual: { status: "unchanged", image: hashBytes(next), unstable: false },
        accessibility: { status: "checked", reused: false, strict: false, violations: [] }
      }
    })
  ])

  const { comments, readStatuses, current } = open("buttons", { report, png: next })
  const objects = memoryObjects()

  const delivery = azureDelivery({
    project,
    objects,
    projectId: "shop",
    hookSecret: "hook",
    artifact: "candidate",
    dashboardUrl: "https://example.org/projects/shop"
  })

  const enqueue = vi.fn<(build: number) => Promise<void>>().mockResolvedValue(undefined)

  const send = (key = "hook") =>
    delivery.answer(
      new Request("https://example.org/api/projects/shop/azure-devops/builds", {
        method: "POST",
        headers: { authorization: "Basic " + Buffer.from("refracto:" + key).toString("base64") },
        body: JSON.stringify({ eventType: "build.complete", resource: { id: 15 } })
      }),
      enqueue
    )

  expect((await send("wrong"))?.status).toBe(401)
  expect(enqueue).not.toHaveBeenCalled()
  enqueue.mockRejectedValueOnce(new Error("unavailable"))
  expect((await send())?.status).toBe(503)
  expect((await send())?.status).toBe(202)
  expect(enqueue).toHaveBeenLastCalledWith(15)
  expect(comments).toEqual([])
  await imagesIn(objects).write(hashBytes(original), original)
  await storedBaselines(objects).updateBaselines(report, [
    { key: "button--primary/default", from: null, to: { image: hashBytes(original), violations: {} } }
  ])
  await delivery.processBuild(15)
  await delivery.processBuild(15)
  expect(comments).toHaveLength(1)
  expect(readStatuses().review).toContain("pending")
  expect(current.thread).toBe("active")
  expect(comments[0]).toContain("1 screenshot, 1 changed")
  expect(comments[0]).toContain("1 story needs review")
  expect(comments[0]).toContain('href="' + current.target + '"')
  expect(comments[0]).toContain('alt="Review screenshots in Refracto"')
  expect(comments[0]).not.toContain(">Review screenshots in Refracto</a>")
  expect(comments[0]).toContain("/comment/cards/review-button.svg")
  expect(comments[0]).not.toContain("<picture>")
  expect(comments[0]).toContain('/comment/changed.svg"')
  expect(comments[0]).toContain('alt="Before"')
  expect(comments[0]).toMatch(/<th style="text-align:right">.*After<\/span>[^<]*%.*alt="Changed".*<\/th>/)
  expect(comments[0]).toContain('href="' + current.target + '/button--primary"><img')
  const pendingComment = comments[0]
  expect(comments[0]).not.toContain("Open the Azure build")
  const records = runsIn(objects)
  const saved = await records.loadRun()
  expect(saved).toMatchObject({
    branch: "buttons",
    commit: "new",
    pullRequest: { number: 7 },
    results: [{ outcome: { visual: { status: "changed" } } }]
  })
  expect(current.target).toBe("https://example.org/projects/shop/runs/" + saved!.id)

  const link = await delivery.answer(
    new Request("https://example.org/api/projects/shop/azure-devops/builds/15"),
    enqueue
  )

  expect(link?.headers.get("location")).toBe("https://example.org/projects/shop/runs/" + saved!.id)

  const watched = watchRuns(records, (id) => delivery.publishReviewStatus(records, id))

  const source = createLocalSource({
    project: "shop",
    projectDir: "",
    configFile: null,
    records: { ...watched, ...storedBaselines(objects) },
    blobs: imagesIn(objects),
    readCheckout: async () => saved!,
    findStorybook: async () => ({ state: "missing" }),
    me: { name: "Reviewer", email: "person@example.org" }
  })

  const url = "https://example.org/api/runs/" + saved!.id + "/review"

  const approved = await handleReviewRequest(
    source,
    new Request(url, {
      method: "POST",
      body: JSON.stringify({ verdicts: { "button--primary": { default: "approved" } }, acceptedIssues: {}, note: "" })
    })
  )

  expect(approved.status).toBe(200)
  expect(current.thread).toBe("closed")
  expect(comments[0]).toContain("Review complete")
  expect(comments[0]).toContain('href="' + current.target + '"')
  expect(comments[0]).toContain(">View run in Refracto</a>")
  expect(comments[0]).not.toContain("/comment/pictures/")
  expect(readStatuses().review).toContain("success")
  await delivery.processBuild(15)
  expect(readStatuses().review).toContain("success")
  const withdrawn = await handleReviewRequest(source, new Request(url, { method: "DELETE" }))
  expect(withdrawn.ok).toBe(true)
  expect(comments[0]).toBe(pendingComment)
  expect(current.thread).toBe("active")
  expect(readStatuses().review).toContain("pending")
  expect(comments).toHaveLength(1)
  current.latest = 16
  await delivery.processBuild(15)
  await expect(delivery.publishReviewStatus(records, saved!.id)).rejects.toThrow("newer Azure")
})

it("keeps the policy blocking for an unsuccessful validation build", async () => {
  const { current, readStatuses, comments } = open()
  current.success = false
  await azureReview(memoryRecords(), { ...(await readAzureBuild(project, 15)), hasStorybook: false }).failed()
  expect(readStatuses().review).toContain("error")
  expect(comments).toEqual([])
})

it("rejects incomplete archives and reuses imported screenshots across retries", async () => {
  const samples = Array.from({ length: 12 }, (_, index) => {
    const data = new PNG({ width: 2, height: 2, fill: true })
    data.data.fill(index + 1)

    return PNG.sync.write(data)
  })

  const archive = Buffer.from(
    zipSync(
      Object.fromEntries(
        samples.map((data) => {
          const hash = hashBytes(data)

          return ["candidate/images/" + hash.slice(0, 2) + "/" + hash + ".png", data]
        })
      )
    )
  )

  const results = Array.from({ length: 678 }, (_, index) => {
    const image = hashBytes(samples[index % samples.length]!)
    const storyId = "button--" + index

    return createResult({
      storyId,
      key: storyId + "/default",
      baseline: null,
      outcome: {
        status: "captured",
        visual: { status: "new", image, previous: null },
        content: null,
        accessibility: { status: "checked", reused: false, strict: false, violations: [] }
      }
    })
  })

  const artifact = {
    report: createRun(results),
    png: Buffer.from(zipSync({ "candidate/images/unlisted.png": samples[0]! }))
  }

  const { current } = open("buttons", artifact)
  const objects = memoryObjects()
  const build = await readAzureBuild(project, 15)
  const capture = () => azureCapture(objects, build, "run", "shop", "candidate")
  await expect(capture()).rejects.toThrow("missing screenshots")
  artifact.png = archive
  const first = await capture()
  expect(first.results).toHaveLength(678)
  expect(current.downloads).toBe(2)
  expect((await capture()).missingPictures).toEqual([])
  expect(current.downloads).toBe(2)

  const content = Buffer.from("preview")
  const hash = hashBytes(content)
  const storybook = { "index.html": hash, "iframe.html": hash, "index.json": hash }
  Object.assign(artifact.report, { storybook })
  const asset = "candidate/storybook/" + hash
  artifact.png = Buffer.from(zipSync({ [asset]: Buffer.from("wrong") }))
  await expect(capture()).rejects.toThrow("Invalid or oversized")
  expect(await objects.has(manifestKey("run"))).toBe(false)

  const files = Array.from({ length: 12 }, (_, i) =>
    Buffer.from("export default " + JSON.stringify("story".repeat(500) + i))
  )

  Object.assign(storybook, Object.fromEntries(files.map((data, i) => [i + ".js", hashBytes(data)])))
  artifact.png = Buffer.from(
    zipSync({
      [asset]: content,
      ...Object.fromEntries(files.map((data) => ["candidate/storybook/" + hashBytes(data), data]))
    })
  )
  const compressed = new Set<string>()
  let writing = 0
  let peak = 0
  let outstanding: number | undefined
  const write = objects.write.bind(objects)
  objects.write = async (key, bytes, options) => {
    if (key.startsWith(ASSETS)) {
      writing++

      if ((await pack(bytes, options)).metadata?.refracto === "gzip") {
        compressed.add(key)
      }

      peak = Math.max(peak, writing)
      await new Promise((resolve) => setTimeout(resolve, 0))
      writing--
    }

    if (key === manifestKey("run")) {
      outstanding = writing
    }

    return write(key, bytes, options)
  }

  await capture()
  expect(compressed).toEqual(new Set(files.map((file) => ASSETS + hashBytes(file))))
  expect(outstanding).toBe(0)
  expect(peak).toBeGreaterThan(1)
  expect(peak).toBeLessThanOrEqual(4)
  expect(await objects.list(ASSETS, 100)).toHaveLength(13)
  expect(await objects.has(manifestKey("run"))).toBe(true)
  expect(await objects.has(ASSETS + hash)).toBe(true)
  expect(current.downloads).toBe(4)
})

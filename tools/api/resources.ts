import { z } from "zod"
import { azureSettings } from "../../packages/refracto-cloudflare/src/azureProjects.ts"
import { manifestSchema, rendererManifest } from "../../packages/refracto/src/adapters/manifests.ts"
import { imageKeys } from "../../packages/refracto/src/adapters/reviewPublisher.ts"
import { azureEvent } from "../../packages/refracto/src/project/azureDelivery.ts"
import { target } from "../../packages/refracto/src/project/captureFarm.ts"
import { progressSchema, publishedRun } from "../../packages/refracto/src/project/partSchema.ts"
import { hash, page, previewSelection } from "../../packages/refracto/src/project/publishing.ts"
import { manifest } from "../../packages/refracto/src/project/receiveStorybook.ts"
import { footer, runType } from "../../packages/refracto/src/project/runStream.ts"
import type { JsonSchema } from "./jsonSchema.ts"
import { input, type Operation } from "./review.ts"

type ReadExport = (file: string, name: string) => JsonSchema

const binary: JsonSchema = { type: "string", format: "binary" }
const bytes = "application/octet-stream"
const gzip = "application/gzip"
const text: JsonSchema = { type: "string" }

const folder = {
  folder: { ...text, description: "Repository-relative project folder. Use an empty value for the root." }
}

const key = "/projects/{projectId}/"

export function publishingRoutes(read: ReadExport) {
  const routes: Operation[] = [
    {
      method: "POST",
      path: "/azure-devops/projects",
      summary: "Connect an Azure validation pipeline",
      body: input(azureSettings),
      response: input(z.object({ projectId: z.string(), settings: z.string(), capture: z.string() })),
      status: 201,
      errors: [409, 503]
    }
  ]

  function add(method: string, path: string, summary: string, options: Partial<Operation> = {}) {
    routes.push({ method, path: key + path, summary, auth: "bearer", query: folder, required: ["folder"], ...options })
  }

  add("GET", "capture-config", "Read the capture farm configuration", { response: input(target) })
  add("GET", "baselines", "Read approved snapshots", {
    query: { ...folder, branch: text },
    required: ["folder", "branch"],
    response: input(z.array(manifestSchema))
  })

  for (const path of ["images", "storybook/assets"]) {
    add("GET", path, "List stored hashes", {
      query: { ...folder, ...input(page).properties },
      response: input(z.array(hash))
    })
  }

  for (const preview of [false, true]) {
    const path = "images/{hash}" + (preview ? "/preview" : "")
    const media = preview ? "image/webp" : "image/png"
    add("GET", path, "Read image bytes", {
      query: { ...folder, length: { type: "integer", minimum: 1, maximum: 1048576 } },
      output: media,
      response: binary
    })
    add("HEAD", path, "Check whether the image exists")
    add("PUT", path, "Store image bytes", {
      body: binary,
      media,
      status: 201,
      extra: [204],
      ...(!preview && { headers: { "If-Match": text }, errors: [412] })
    })
  }

  const progress = input(progressSchema)
  add("GET", "runs/{runId}/progress", "Read capture progress", { response: progress })
  add("PUT", "runs/{runId}/progress", "Save capture progress", { body: progress, status: 204 })

  const lines = (row: JsonSchema) => ({
    description: "One JSON value per line. Send the header, run slices and a final count.",
    anyOf: [row, input(footer)]
  })

  add("POST", "runs", "Publish a completed run", { media: runType, body: lines(input(publishedRun)), status: 201 })
  add("GET", "runs/{runId}/results", "Stream saved results", {
    output: runType,
    response: lines(read("contracts/runRecord", "RunRecord"))
  })
  add("HEAD", "runs/{runId}/storybook", "Check for a run preview")
  add("PUT", "runs/{runId}/storybook", "Publish the run preview", { body: input(manifest), status: 201, extra: [204] })
  add("PUT", "pull-requests/{number}/storybook", "Select the current preview", {
    body: input(previewSelection),
    status: 204,
    extra: [202]
  })
  const session = { query: {}, required: [] }
  add("POST", "storybook/sessions", "Start a Storybook upload", {
    ...session,
    auth: "either",
    status: 201,
    response: input(z.object({ key: z.string() }))
  })
  add("PUT", "storybook/assets/{hash}", "Upload an asset with a CI proof or upload session", {
    body: binary,
    media: bytes,
    required: [],
    status: 201,
    extra: [204]
  })
  add("PUT", "storybook", "Publish the project Storybook", { ...session, body: input(manifest), status: 201 })
  add("GET", "comment-pictures/{file}", "Read a picture for a review comment", {
    ...session,
    auth: "either",
    output: "image/*",
    response: binary
  })

  add("GET", "azure-devops/builds/{buildId}", "Open the published Azure review", {
    ...session,
    auth: "public",
    status: 302
  })

  add("POST", "azure-devops/builds", "Receive an Azure build completion", {
    ...session,
    auth: "hook",
    body: input(azureEvent),
    response: input(z.object({ runId: z.string().nullable() })),
    extra: [204],
    errors: [503]
  })

  return routes
}

export function farmRoutes(read: ReadExport) {
  const coordinator = (name: string) => read("farm/coordinator", name)
  const compressed = (schema: JsonSchema) => ({ ...binary, "x-decompressed-schema": schema })
  const run = read("contracts/runRecord", "RunRecord")
  const result = read("contracts/runRecord", "StoryResult")

  const publication: JsonSchema = {
    type: "array",
    prefixItems: [run, { type: "array", items: { type: "array", items: result } }],
    minItems: 2,
    maxItems: 2
  }

  const routes: Operation[] = []

  function add(method: string, path: string, summary: string, options: Partial<Operation> = {}) {
    routes.push({ method, path, summary, auth: "bearer", ...options })
  }

  add("GET", "/renderer", "Read the deployed renderer", { response: input(rendererManifest), extra: [204] })
  add("POST", "/image-inventory", "Look up stored images", {
    body: input(imageKeys),
    response: binary,
    output: bytes,
    extra: [204]
  })
  add("POST", "/retire", "Retire images", { body: input(imageKeys), status: 204 })
  add("POST", "/publish", "Publish measured results", {
    body: compressed(publication),
    media: gzip,
    status: 204,
    errors: [413]
  })
  add("GET", "/objects/{key}", "Read a farm object", { response: binary, output: bytes, headers: { Range: text } })
  add("HEAD", "/objects/{key}", "Check for a farm object")
  add("PUT", "/objects/{key}", "Store a farm object", { body: binary, media: bytes, status: 204 })
  add("POST", "/runs", "Start the capture workers", {
    body: { allOf: [coordinator("RunPlan"), input(z.object({ program: hash }))] },
    response: input(z.object({ id: z.uuid(), machines: z.int() }))
  })
  const prefix = "/runs/{runId}/"
  add("GET", prefix + "machine", "Wait for a worker", { response: text, extra: [204] })
  add("POST", prefix + "alive", "Keep a run alive", { status: 204 })
  add("PUT", prefix + "preparation", "Supply the capture inputs", { body: coordinator("Arrival"), status: 204 })
  add("PUT", prefix + "tasks", "Queue a batch of tasks", {
    body: compressed(coordinator("TaskBatch")),
    media: gzip,
    status: 204
  })
  add("GET", prefix + "answers", "Stream worker answers", {
    query: { from: { type: "integer", minimum: 0 } },
    output: gzip,
    response: compressed(coordinator("AnswerLine")),
    extra: [204]
  })
  add("POST", prefix + "close", "Stop a run", { status: 204 })

  return routes
}

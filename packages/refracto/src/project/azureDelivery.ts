import { timingSafeEqual } from "node:crypto"
import { z } from "zod"
import { readAzureBuild, SupersededBuild, type AzureProject } from "../adapters/azure/build.ts"
import { runsIn } from "../adapters/objectStorage.ts"
import { manifestKey } from "../adapters/storybookKeys.ts"
import type { DeletableObjects } from "../contracts/objectStore.ts"
import type { RunStore } from "../contracts/recordStore.ts"
import { isOnMain } from "../engine/mainBranch.ts"
import { createRunId } from "../engine/runParts.ts"
import { runAddress } from "../reviewAddress.ts"
import { azureCapture } from "./azureCapture.ts"
import { withAzureLease } from "./azureLease.ts"
import { azureReview, azureReviewPublisher } from "./azureReview.ts"

const id = z.int().positive()
const required = z.string().min(1)

const connection = z.object({
  projectId: z.string().regex(/^[a-z0-9]{1,20}$/),
  organization: required,
  project: required,
  repository: z.uuid(),
  pipeline: id,
  publisherId: z.uuid(),
  targetBranch: required.default("main"),
  artifact: required.default("refracto"),
  token: required,
  hookSecret: required
})

export const azureEvent = z.object({ eventType: z.literal("build.complete"), resource: z.object({ id }) })
const origin = z.object({ buildId: id, number: id, iteration: id, commit: required, mergeCommit: required })
const bindingKey = (run: string) => "azure-builds/" + run + ".json"
const linkKey = (id: number) => "azure-links/" + id + ".txt"
const json = { contentType: "application/json" }

const encode = (value: z.infer<typeof origin>) => new TextEncoder().encode(JSON.stringify(value))

/** A private dashboard binding. Keep the Azure PAT off the agent and scope the service hook to one project. */
export function azureConnection(value: string) {
  const { token, projectId, hookSecret, artifact, ...project } = connection.parse(JSON.parse(value))

  return {
    projectId,
    hookSecret,
    artifact,
    project: { ...project, readToken: async () => "Basic " + Buffer.from(":" + token).toString("base64") }
  }
}

interface Delivery {
  project: AzureProject
  projectId: string
  hookSecret: string
  artifact: string
  dashboardUrl?: string
  objects: DeletableObjects
}

/** A replay of Azure's build-complete event also retries a failed status or comment without replacing the saved review. */
export function azureDelivery({ project, projectId, objects, artifact, dashboardUrl, hookSecret }: Delivery) {
  const path = "/api/projects/" + projectId + "/azure-devops/builds"
  const authorization = Buffer.from("Basic " + Buffer.from("refracto:" + hookSecret).toString("base64"))

  const lookup = async (run: string) => {
    const found = await objects.read(bindingKey(run))

    return (
      found && {
        ...origin.parse(JSON.parse(new TextDecoder().decode(found.bytes))),
        dashboardUrl,
        hasStorybook: await objects.has(manifestKey(run))
      }
    )
  }

  const publish = azureReviewPublisher(project, lookup)

  async function publishReviewStatus(records: RunStore, run: string) {
    const saved = await lookup(run)

    if (saved) {
      await withAzureLease(objects, saved.number, () => publish(records, run))
    }
  }

  async function receive(buildId: number) {
    const build = await readAzureBuild(project, buildId)

    if (isOnMain(build)) {
      throw new Error("Choose a feature branch for Azure validation.")
    }

    const run = createRunId(new Date(build.queued)).replace(/Z$/, "-" + buildId + "Z")

    await withAzureLease(objects, build.number, async (checkLease) => {
      const records = runsIn(objects, undefined, { createOnly: true })
      const review = azureReview(records, { ...build, dashboardUrl, hasStorybook: false })

      if (!build.completed) {
        await review.started()

        return
      }

      if (!build.succeeded) {
        await review.failed()

        return
      }

      const binding = origin.parse(build)
      const saved = await lookup(run)

      if (!saved) {
        if (!(await objects.write(bindingKey(run), encode(binding), { ...json, createOnly: true }))) {
          throw new Error("Another delivery is saving the Azure build.")
        }
      } else if (
        saved.iteration !== build.iteration ||
        saved.mergeCommit !== build.mergeCommit ||
        saved.commit !== build.commit ||
        saved.number !== build.number ||
        saved.buildId !== buildId
      ) {
        throw new Error("The Azure build does not match its saved origin.")
      }

      if (!(await records.openRun(run))) {
        await review.started()

        try {
          const capture = await azureCapture(objects, build, run, projectId, artifact, checkLease)
          checkLease()
          await records.saveRun(capture)
        } catch (error) {
          checkLease()
          await review.failed()
          throw error
        }
      }

      checkLease()
      await objects.write(linkKey(buildId), new TextEncoder().encode(run), {
        contentType: "text/plain",
        createOnly: true
      })
      checkLease()
      await publish(records, run)
    })
  }

  async function answer(request: Request, enqueue: (buildId: number) => Promise<void>) {
    const pathname = new URL(request.url).pathname

    // The task knows its build ID before Azure sends the build-completed event.
    if (request.method === "GET" && pathname.startsWith(path + "/") && dashboardUrl) {
      const build = pathname.slice(path.length + 1)
      const saved = /^[1-9]\d{0,12}$/.test(build) ? await objects.read(linkKey(Number(build))) : null

      if (!saved) {
        return new Response(
          "This build has no published review yet. Check the pull request after the pipeline finishes.",
          { status: 404, headers: { "cache-control": "no-store" } }
        )
      }

      return Response.redirect(runAddress(dashboardUrl, new TextDecoder().decode(saved.bytes)), 302)
    }

    if (pathname !== path) {
      return null
    }

    if (request.method !== "POST") {
      return new Response(null, { status: 405 })
    }

    const supplied = Buffer.from(request.headers.get("authorization") ?? "")

    if (supplied.length !== authorization.length || !timingSafeEqual(supplied, authorization)) {
      return new Response(null, { status: 401 })
    }

    const event = azureEvent.safeParse(await request.json().catch(() => null))

    if (!event.success) {
      return new Response(null, { status: 400 })
    }

    try {
      await enqueue(event.data.resource.id)

      return new Response(null, { status: 202 })
    } catch {
      return new Response(null, { status: 503 })
    }
  }

  async function processBuild(buildId: number) {
    try {
      await receive(buildId)
    } catch (error) {
      if (!(error instanceof SupersededBuild)) {
        throw error
      }
    }
  }

  return { answer, processBuild, publishReviewStatus }
}

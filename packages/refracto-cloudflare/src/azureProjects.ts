import { projectObjects } from "@better-apps/refracto/adapters/projectObjects"
import type { ObjectStore } from "@better-apps/refracto/contracts/objectStore"
import { hashBytes } from "@better-apps/refracto/hash"
import { azureConnection } from "@better-apps/refracto/project/azureDelivery"
import { z } from "zod"
import type { Members } from "./members.ts"
import type { OrganizationRecords, Project } from "./organizationRecords.ts"
import { refuse } from "./sameSite.ts"
import { sealWith } from "./sealed.ts"
import type { Reviewer } from "./signIn.ts"

export const azureSettings = z.object({
  organizationId: z.string().min(1),
  organization: z
    .string()
    .trim()
    .regex(/^[a-z0-9][a-z0-9-]{0,49}$/i),
  project: z
    .string()
    .trim()
    .min(1)
    .max(64)
    .refine((value) => !/[\\/]/.test(value) && !/^\.+$/.test(value)),
  pipeline: z.int().positive(),
  token: z.string().trim().min(20).max(256),
  folder: z
    .string()
    .trim()
    .max(240)
    .refine(
      (value) => !value || value.split("/").every((part) => !!part && !/^\.+$/.test(part) && !part.includes("\\"))
    )
})

const key = "azure-connection/settings"
const identifier = z.object({ id: z.uuid(), name: z.string().min(1) })

const definition = z.object({
  id: z.int(),
  project: identifier,
  repository: identifier.extend({ type: z.literal("TfsGit"), defaultBranch: z.string().regex(/^refs\/heads\/.+/) })
})

interface Options {
  records: Pick<OrganizationRecords, "addProject" | "findEmployers" | "deleteProject">
  members: Pick<Members, "listRoles">
  objects: ObjectStore
  address: string
  secret: string
  farm?: string | undefined
}

const random = () => Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64url")

/** The administrator supplies a dedicated publisher PAT once. Neither the browser extension nor the capture pipeline gets it. */
export function azureProjects({ objects, records, members, address, secret, farm }: Options) {
  const box = sealWith(secret, "azure-project-connection")

  async function connect(request: Request, reviewer: Reviewer) {
    const parsed = azureSettings.safeParse(await request.json().catch(() => null))

    if (!parsed.success) {
      return refuse(400, "Check the Azure organization, project, pipeline ID and access token.")
    }

    const { organizationId, organization, project, pipeline, token, folder } = parsed.data
    const roles = await members.listRoles(reviewer.id)
    const employers = await records.findEmployers(reviewer, [...roles.keys()])

    if (!employers.some((org) => org.id === organizationId && roles.get(org.workosId) === "admin")) {
      return refuse(403, "An organization admin must connect Azure DevOps.")
    }

    if (!farm) {
      return refuse(409, "This dashboard has no worker farm.")
    }

    const root = "https://dev.azure.com/" + organization + "/"

    async function read(path: string) {
      const response = await fetch(root + path, {
        redirect: "error",
        headers: {
          authorization: "Basic " + Buffer.from(":" + token).toString("base64"),
          accept: "application/json",
          "x-tfs-fedauthredirect": "Suppress",
          "x-vss-forcemsapassthrough": "true"
        }
      })

      if (!response.ok) {
        throw new Error("Cannot verify the Azure connection.")
      }

      return response.json()
    }

    const checked = await Promise.all([
      read("_apis/connectionData").then((value) =>
        z.object({ authenticatedUser: z.object({ id: z.uuid() }) }).parse(value)
      ),
      read(encodeURIComponent(project) + "/_apis/build/definitions/" + pipeline + "?api-version=7.1").then((value) =>
        definition.parse(value)
      )
    ]).catch(() => null)

    if (!checked || checked[1].id !== pipeline) {
      return refuse(400, "Check that the publisher can read this Azure Repos pipeline and its repository.")
    }

    const [identity, build] = checked
    const repository = build.repository

    const projectId = await records.addProject({
      organizationId,
      host: "dev.azure.com",
      repositoryId: repository.id,
      repository: organization + "/" + build.project.name + "/_git/" + repository.name,
      folder,
      name: folder || repository.name,
      isOpenToEveryone: false
    })

    if (!projectId) {
      return refuse(409, "This Azure repository and folder are already linked.")
    }

    const place = { organization: organizationId, project: projectId }
    const files = projectObjects(objects, place)

    const connection = {
      projectId,
      organization,
      project: build.project.id,
      repository: repository.id,
      pipeline,
      targetBranch: repository.defaultBranch.slice("refs/heads/".length),
      publisherId: identity.authenticatedUser.id,
      hookSecret: random()
    }

    const upload = { contentType: "application/octet-stream", createOnly: true }
    const credential = "rfc_" + random()

    try {
      const encoded = await box.seal(JSON.stringify({ ...connection, token }), projectId)

      if (!(await files.write(key, Buffer.from(encoded), upload))) {
        throw new Error("Cannot save the connection.")
      }

      if (
        !(await files.write("azure-connection/capture.sha256", Buffer.from(hashBytes(Buffer.from(credential))), upload))
      ) {
        throw new Error("Cannot save farm access.")
      }
    } catch {
      await records.deleteProject(projectId)

      return refuse(503, "Refracto couldn't save this connection. Try again.")
    }

    return Response.json(
      {
        projectId,
        settings: JSON.stringify({ ...connection, dashboard: address }),
        capture: JSON.stringify({ ...place, address: farm, key: credential })
      },
      { status: 201, headers: { "cache-control": "no-store" } }
    )
  }

  async function lookup(project: Project) {
    const files = projectObjects(objects, { organization: project.organizationId, project: project.id })
    const saved = await files.read(key)

    if (!saved) {
      return null
    }

    const opened = await box.open(new TextDecoder().decode(saved.bytes), project.id)

    if (!opened) {
      throw new Error("Cannot open this Azure connection.")
    }

    const azure = azureConnection(opened)

    return { ...azure, dashboardUrl: address + "/projects/" + project.id }
  }

  return { connect, lookup }
}

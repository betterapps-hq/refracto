import { memoryObjects } from "@better-apps/refracto/fixtures/memoryObjects"
import { afterEach, expect, it, vi } from "vite-plus/test"
import { azureProjects } from "./azureProjects.ts"
import { memoryDatabase } from "./fixtures/memoryDatabase.ts"
import { organizationRecords } from "./organizationRecords.ts"

afterEach(() => {
  vi.unstubAllGlobals()
})

it("limits enrollment to admins and separates capture and hook secrets from the publisher token", async () => {
  const records = organizationRecords(await memoryDatabase())
  await records.addOrganization({ id: "contoso", workosId: "org_contoso", name: "Contoso" })
  const objects = memoryObjects()
  const token = "private-publisher-token"
  const reviewer = { id: "bob", name: "Bob", email: "bob@example.com", accounts: new Map() }
  const address = "https://review.example.com"

  const settings = {
    organizationId: "contoso",
    organization: "contoso",
    project: "Web",
    pipeline: 3,
    token,
    folder: ""
  }

  const request = () =>
    new Request(address + "/api/azure-devops/projects", { method: "POST", body: JSON.stringify(settings) })

  const publisherId = crypto.randomUUID()
  const repository = { name: "shop", id: crypto.randomUUID(), type: "TfsGit", defaultBranch: "refs/heads/main" }

  const read = vi.fn<(url: string) => Promise<Response>>(async (url: string) =>
    Response.json(
      url.endsWith("/connectionData")
        ? { authenticatedUser: { id: publisherId } }
        : { id: 3, project: { name: "Web", id: crypto.randomUUID() }, repository }
    )
  )

  vi.stubGlobal("fetch", read)
  let admin = false

  const connector = azureProjects({
    records,
    objects,
    address,
    secret: "test-secret",
    farm: "https://farm.example.com",
    members: { listRoles: async () => new Map([["org_contoso", admin ? ("admin" as const) : ("reviewer" as const)]]) }
  })

  expect((await connector.connect(request(), reviewer)).status).toBe(403)
  expect(read).not.toHaveBeenCalled()
  admin = true
  const result = await connector.connect(request(), reviewer)
  expect(result.status).toBe(201)
  const text = await result.text()
  expect(text).not.toContain(token)
  const response = JSON.parse(text)
  const settingsForHook = JSON.parse(response.settings)
  expect(settingsForHook).toMatchObject({ publisherId, repository: repository.id })
  expect(response.capture).not.toContain(settingsForHook.hookSecret)
  const project = await records.findProject(response.projectId)

  if (!project) {
    throw new Error("Project not saved.")
  }

  const connection = await connector.lookup(project)
  expect(connection?.hookSecret).toBe(settingsForHook.hookSecret)
  expect(await connection?.project.readToken()).toBe("Basic " + Buffer.from(":" + token).toString("base64"))
  expect(await connector.lookup({ ...project, organizationId: "another" })).toBeNull()
  expect((await connector.connect(request(), reviewer)).status).toBe(409)
})

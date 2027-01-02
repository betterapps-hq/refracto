import assert from "node:assert/strict"
import { test } from "node:test"
import { planSetup } from "./settings/setup.mjs"

const context = { organization: "contoso", project: { id: crypto.randomUUID() } }

const settings = {
  ...context,
  project: context.project.id,
  repository: crypto.randomUUID(),
  pipeline: 3,
  projectId: "shop",
  publisherId: crypto.randomUUID(),
  dashboard: "https://app.refracto.dev",
  hookSecret: "s".repeat(40),
  targetBranch: "main"
}

const existing = []

async function read(path) {
  if (path.includes("definitions")) {
    return { id: 3, name: "PR", repository: { type: "TfsGit", id: settings.repository, name: "Shop" } }
  }

  return {
    value: existing
      .values()
      .filter((change) => path.startsWith(change.path))
      .map((change) => ({ ...change.body, status: "enabled" }))
      .toArray()
  }
}

await test("resumes partial setup, verifies publisher and never overwrites policies", async () => {
  const plan = () => planSetup(context, settings, read)
  const { changes } = await plan()
  assert.equal(changes.length, 3)
  assert.equal(changes[0].body.consumerInputs.basicAuthPassword, settings.hookSecret)
  assert.equal(changes[2].body.settings.authorId, settings.publisherId)
  existing.push(changes[0])
  assert.equal((await plan()).changes.length, 2)
  existing.push(...changes.slice(1))
  assert.deepEqual((await plan()).changes, [])
  existing[2].body.isBlocking = false
  await assert.rejects(plan, /will not overwrite/)
})

await test("checks the signed-in Azure tenant before reading the pipeline", async () => {
  await assert.rejects(
    planSetup(context, { ...settings, organization: "elsewhere" }, () => assert.fail()),
    /this Azure project/
  )
})

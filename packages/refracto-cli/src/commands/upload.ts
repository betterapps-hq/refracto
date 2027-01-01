import { defineCommand } from "../defineCommand.ts"

const projectId = { type: "string", valueHint: "id", description: "Public ID of the dashboard project" } as const

const dashboard = {
  type: "string",
  valueHint: "url",
  description: "HTTPS address of your self-hosted dashboard"
} as const

export const upload = defineCommand({
  description: "Publish Storybook to your project",
  args: {
    projectId,
    dashboard,
    storybookDir: { type: "string", valueHint: "folder", description: "Upload this prebuilt Storybook" }
  },
  run: async ({ args }) => (await import("../upload.ts")).upload(args)
})

export const token = defineCommand({
  description: "Create a project upload token or revoke the current one",
  args: {
    projectId,
    dashboard,
    revoke: { type: "boolean", description: "Stop accepting uploads with this project token" }
  },
  run: async ({ args }) => (await import("../upload.ts")).manageToken(args)
})

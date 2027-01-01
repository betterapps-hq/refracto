import { defineCommand } from "../defineCommand.ts"
import { CAPTURE_ON } from "./sharedArguments.ts"

export const init = defineCommand({
  description: "Add Refracto to this repository",
  args: {
    projectId: { type: "string", valueHint: "id", description: "The public ID of your dashboard project" },
    captureOn: CAPTURE_ON,
    dashboard: { type: "string", valueHint: "url", description: "Your self-hosted dashboard’s HTTPS address" },
    yes: { type: "boolean", description: "Add everything without asking" }
  },
  run: async ({ args: { json, yes, projectId, captureOn, dashboard } }) => {
    const command = await import("../setup/init.ts")

    return command.init({ json, yes, projectId, captureOn, dashboard })
  }
})

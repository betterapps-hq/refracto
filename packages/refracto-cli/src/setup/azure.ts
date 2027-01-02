import { CommandError } from "@better-apps/refracto/commandError"
import type { PackageManager } from "@better-apps/refracto/project/packageManager"
import type { CaptureSettings } from "./planSetup.ts"

export function azureRepository(remote: string) {
  return /^(?:https:\/\/(?:[^/@]+@)?(?:dev\.azure\.com\/[^/]+|[\w-]+\.visualstudio\.com)\/(?:[^/]+\/)?_git\/[^/]+|git@ssh\.dev\.azure\.com:v3\/[^/]+\/[^/]+\/[^/]+|ssh:\/\/git@ssh\.dev\.azure\.com\/v3\/[^/]+\/[^/]+\/[^/]+)\/?$/i.test(
    remote.trim()
  )
}

const install = {
  npm: "npm ci",
  pnpm: "npm install --global corepack && corepack enable && pnpm install --frozen-lockfile",
  yarn: "corepack enable && yarn install --immutable",
  bun: "npm install --global bun && bun install --frozen-lockfile"
}

export function azurePipeline(folder: string, manager: PackageManager["name"], capture: CaptureSettings) {
  if (!/^[\w./ -]*$/.test(folder) || !["azure", "refracto"].includes(capture.captureOn)) {
    throw new CommandError("Choose Azure Pipelines or Refracto and a project folder without shell metacharacters.", {
      code: "invalidOption"
    })
  }

  const farm = capture.captureOn === "refracto"
  const cwd = folder ? "\n    workingDirectory: " + JSON.stringify(folder) : ""
  const run = ["npm", "bun"].includes(manager) ? manager + " run" : manager

  return `trigger: none

pool:
  vmImage: ubuntu-latest

steps:
  - checkout: self
    persistCredentials: false
  - task: UseNode@1
    inputs:
      version: "26.x"
  - script: ${install[manager]}
  - script: ${run} build:storybook${cwd}
${farm ? "" : "  - script: npx playwright install --with-deps chromium" + cwd + "\n"}  - task: Refracto@0
    name: refracto
    inputs:
      folder: ${JSON.stringify(folder || ".")}
      storybookDir: storybook-static
      publishStorybook: true
      projectUrl: ${JSON.stringify(capture.dashboardUrl)}
${farm ? '      captureConnection: "$(REFRACTO_AZURE_CAPTURE)"\n' : ""}  - publish: $(refracto.resultsDirectory)
    artifact: refracto
`
}

# Refracto for Azure Pipelines

Capture screenshots of your Storybook stories and check accessibility on an Azure Pipelines agent. Run one capture or
split the work across a matrix of agents. Connect the dashboard to Azure Repos for visual approval.

## Run your first capture

Install `@better-apps/refracto-cli` and `playwright` as development dependencies in your Storybook project. Commit the
updated lockfile. For a project using npm and Chromium, add these steps to your pipeline.

```yaml
pool:
  vmImage: ubuntu-latest

steps:
  - task: UseNode@1
    inputs:
      version: "26.x"
  - script: npm ci
  - script: npx playwright install --with-deps chromium
  - task: RefractoDev@0
    name: refracto
```

The task builds Storybook unless you supply an existing build. Install any other browsers your project uses. Keep the
standard JSON reporter enabled. No Refracto token or storage key is needed.

## Use a prebuilt Storybook

For a package in a monorepo, replace the last step with the following. The build must already exist at
`packages/ui/storybook-static/index.json`.

```yaml
- task: RefractoDev@0
  name: refracto
  inputs:
    folder: packages/ui
    storybookDir: storybook-static
```

## Inspect the results

The task fails on missing results, capture errors or accessibility failures. With no baseline, new screenshots appear in
the report as awaiting review. They don't fail the capture step on their own.

The agent keeps the report and images in a temporary folder for this job. To keep a copy in Azure DevOps, add this
optional step after the named task. Anyone with access to the artifact can view the screenshots.

```yaml
- publish: $(refracto.resultsDirectory)
  artifact: refracto
  condition: and(succeededOrFailed(), ne(variables['refracto.resultsDirectory'], ''))
```

## Split hundreds of screenshots across agents

Build Storybook once and give each matrix job the same files. This npm example uses three agents with two browsers each.
Lower `maxParallel` or `workers` to fit your available jobs and memory. With a single parallel job, Azure queues the
parts. A single capture usually finishes sooner on that plan because it installs dependencies once.

```yaml
pool:
  vmImage: ubuntu-latest

jobs:
  - job: Build
    steps:
      - task: UseNode@1
        inputs:
          version: "26.x"
      - script: npm ci
      - script: npm run build:storybook
      - publish: storybook-static
        artifact: storybook

  - job: Capture
    dependsOn: Build
    strategy:
      maxParallel: 3
      matrix:
        first: { partIndex: "1" }
        second: { partIndex: "2" }
        third: { partIndex: "3" }
    steps:
      - task: UseNode@1
        inputs:
          version: "26.x"
      - script: npm ci
      - script: npx playwright install --with-deps chromium
      - task: DownloadPipelineArtifact@2
        inputs:
          artifactName: storybook
          targetPath: $(Build.SourcesDirectory)/storybook-static
      - task: RefractoDev@0
        name: capture
        inputs:
          storybookDir: storybook-static
          part: $(partIndex)/3
          workers: "2"
      - publish: $(capture.resultsDirectory)
        artifact: part-$(partIndex)

  - job: Combine
    dependsOn: Capture
    steps:
      - task: UseNode@1
        inputs:
          version: "26.x"
      - script: npm ci
      - task: DownloadPipelineArtifact@2
        inputs:
          itemPattern: "part-*/**"
          targetPath: $(Pipeline.Workspace)/parts
      - task: RefractoDev@0
        name: refracto
        inputs:
          partsDirectory: parts
      - publish: $(refracto.resultsDirectory)
        artifact: refracto
```

Use the same CLI version and configuration in every job. Only the final job publishes the `refracto` artifact. The merge
fails if parts are missing, overlap or disagree on which stories to capture. For a required pull request check, connect
the dashboard to Azure Repos and set a branch policy. A successful capture alone doesn't grant approval.

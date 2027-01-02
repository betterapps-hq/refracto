# Refracto for Azure Pipelines

Review Storybook changes in Azure Repos. Refracto posts a summary and side-by-side previews on each pull request. A
required status keeps changes from merging until a reviewer approves them. The dashboard keeps your approved baselines
and one Storybook preview per pull request.

## Connect a managed project

1. Install this extension and choose a dedicated Azure Repos YAML pipeline for the Storybook. If you need a pipeline,
   save a starter pipeline without running it. Note the numeric definition ID from the pipeline URL.
2. In [Refracto](https://app.refracto.dev/projects/new), select **Azure DevOps**. A Refracto organization admin connects
   the pipeline using a dedicated Azure publisher identity with Build read, Code read and write and PR status
   permissions. Refracto encrypts its token. Never put that token into a build.
3. Run the init command shown in Refracto in your Azure Repos checkout. Commit the generated configuration, pipeline and
   lockfile. Point the pipeline at the generated YAML. Save the capture connection as a secret pipeline variable named
   `REFRACTO_AZURE_CAPTURE`. Grant access only to trusted builds. Anyone who can modify the pipeline or its dependencies
   can use this project's capture capacity.
4. Open **Project settings → Refracto** in Azure DevOps. Paste the separate connection settings from Refracto. Select
   **Review changes**, check the repository and target branch, then select **Apply changes**. Your account needs
   permission to manage service hooks and edit branch policies. Refracto adds a build completion hook, a required build
   and the **Refracto screenshots** status. Repeat setup safely if a step fails.
5. Open a PR. The worker farm captures the screenshots. Azure publishes the report and Storybook as a pipeline artifact.
   The dashboard verifies the build and compares the screenshots with the approved baselines. Open the review from the
   PR comment to approve the first set.

## Run a capture on an Azure agent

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

Build Storybook once. The planning step chooses how many agents to use. Scaling is enabled by default with no configured
cap. Set `scale: false` for one capture agent or `maxParallel: "3"` to plan at most three. This reduces setup minutes
and leaves capacity for other pipelines. Set `workers` separately for browser concurrency within each job. With one
available slot, use a single capture task to avoid repeated setup.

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
      - task: RefractoDev@0
        name: plan
        inputs:
          plan: true
          storybookDir: storybook-static
          scale: true
          # maxParallel: "3"
      - publish: storybook-static
        artifact: storybook

  - job: Capture
    dependsOn: Build
    strategy:
      matrix: $[ dependencies.Build.outputs['plan.matrix'] ]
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
          part: $(part)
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
          # projectUrl: https://app.refracto.dev/projects/<projectId>
      - publish: $(refracto.resultsDirectory)
        artifact: refracto
```

Use the same CLI version and configuration in every job. Only the final job publishes the `refracto` artifact. The merge
fails if parts are missing, overlap or disagree on which stories to capture. For a required pull request check, connect
the dashboard to Azure Repos and set a branch policy. A successful capture alone doesn't grant approval.

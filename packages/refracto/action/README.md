![Refracto — Visual testing for Storybook](https://app.refracto.dev/assets/refracto-social.png)

Refracto compares Storybook screenshots with approved baselines on every pull request. Review visual changes before
merging, whether you build Storybook with Vite, webpack, or another builder.

## Set up your project

From the Git repository that contains Storybook, run `npx @better-apps/refracto-cli init`. Select the packages you want
to test, choose how to use Refracto and link each package to its own project ID.

| Hosting                                | Where screenshots run        | Generated integration    |
| -------------------------------------- | ---------------------------- | ------------------------ |
| Refracto’s managed cloud (recommended) | Refracto’s workers           | GitHub Action            |
| Self-hosted with a farm                | Your dashboard’s worker farm | GitHub Action            |
| Self-hosted with GitHub Actions        | GitHub runners               | Reusable matrix workflow |

Managed setup skips the processing question. Sign in to find the project linked to this repository and folder, or supply
its public ID. For self-hosting, enter the dashboard’s HTTPS origin and select where to process screenshots.

Setup installs `@better-apps/refracto-cli`, records the project in `refracto.config.ts` (`.mts` for CommonJS) and
creates two workflows. Commit both workflows, the configuration, package manifest and lockfile. The trusted publishing
workflow must be on the default branch. The dashboard checks GitHub identity and writes to its own storage. Keep storage
credentials out of the repository.

To publish Storybook, run `npx refracto login` and then `npx refracto`. Use
`npx refracto --storybook-dir storybook-static` for a prebuilt site. Publishing replaces the project’s Storybook,
including any uncommitted changes. Screenshot comparisons run separately in CI. The Action authenticates with GitHub and
needs no upload token.

## Managed capture with the GitHub Action

Choose Refracto’s managed cloud in `refracto init` to generate this workflow. The Action reads `projectId` from the same
config as `npx refracto`. One Linux runner coordinates capture across the farm.

```yaml
name: Refracto

on:
  pull_request:
  push:
    branches: [main]
  workflow_dispatch:

jobs:
  refracto:
    runs-on: ubuntu-latest
    permissions:
      contents: read
      actions: read
      id-token: write
    steps:
      - uses: actions/checkout@v7
        with:
          fetch-depth: 2
          persist-credentials: false
      - uses: betterapps-hq/refracto-github-action@v0
```

To block merges, require the job that runs the Action (`refracto` above). Add the
[separate publishing workflow](#a-dashboard-for-your-team) to send reviews to the dashboard. Neither workflow needs a
personal access token or storage keys.

## Reusable workflow for parallel GitHub runners

Scaling is on by default. Set `scale: false` under `with` to use one capture runner. Set `max-parallel: "3"` to use at
most three per project. With no cap, Refracto sizes the matrix from the workload within GitHub’s 256-job limit. Smaller
plans reduce duplicate setup time and leave more agents available for other builds. The composite Action always uses the
caller’s job. These options only affect runner-based capture.

For self-hosting without a worker farm, use the reusable workflow with your own dashboard.

```yaml
name: Refracto

on:
  pull_request:
  push:
    branches: [main]
  workflow_dispatch:

permissions:
  contents: read
  actions: read
  id-token: write

jobs:
  refracto:
    uses: betterapps-hq/refracto-github-action/.github/workflows/review.yml@v0
    with:
      capture-on: github
```

The runs on `main` capture every story and keep the results. A pull request then captures only the stories that load
something different, and can show the approved pictures next to the new ones. When Refracto can't be sure what a change
affects, it captures every story and says why.

To block merges, make `refracto / Result` a required check. When one machine did everything and nothing needs a review,
GitHub shows it as skipped, which counts as passed.

## Shared inputs

The Action and reusable workflow read the config next to your Storybook. For managed projects, `init` writes just
`projectId`. For self-hosted projects it also adds the dashboard’s origin.

```ts
export default {
  projectId: "shop",
  dashboard: "https://refracto.example.com"
}
```

Use `with:` on the Action step or the reusable workflow job to override individual settings for capture. The trusted
publishing workflow always uses its own `address` from the default branch.

| Setting        | Default                                             | What it does                                                                          |
| -------------- | --------------------------------------------------- | ------------------------------------------------------------------------------------- |
| `project-id`   | `projectId` from config                             | Public project ID                                                                     |
| `dashboard`    | `dashboard` from config or Refracto’s managed cloud | HTTPS origin of your self-hosted dashboard                                            |
| `folder`       | `.`                                                 | The project's folder, which has `.storybook` and `refracto.config.ts` in it           |
| `install`      | `pnpm install` or `npm ci`                          | How to install the dependencies. Yarn and Bun need this. Later runs may skip it       |
| `before-build` | Nothing                                             | What to run before the Storybook is built, such as `pnpm --filter "my-app^..." build` |
| `node-version` | `24`                                                | The version of Node                                                                   |

To check several projects, add a job for each one with its own `folder`.

Yarn 2 and later need `corepack enable` in both `install` and `before-build`, because later runs skip `install`.

## Use a prebuilt Storybook

Both integrations install the project dependencies so they can run your version of Refracto. Choose one input below to
skip `before-build` and the Storybook build. Leave both unset to build from source.

- `storybook-dir` points to a directory inside `folder`. The Action can use output from a previous step in the same job.
  The reusable workflow starts with a fresh checkout, so this directory must be in the repository.
- `storybook-artifact` names an artifact uploaded by an earlier job in this workflow run. Put `index.json`,
  `iframe.html` and the rest of the static site at the artifact root. Use a distinct name for the input artifact.

For example, after building Storybook in the current job, add this step.

```yaml
- uses: betterapps-hq/refracto-github-action@v0
  with:
    storybook-dir: storybook-static
```

To share a build across jobs, upload the output in your `build` job with `actions/upload-artifact@v7`, using
`name: built-storybook` and `path: storybook-static`. Then add this job under `jobs`.

```yaml
refracto:
  needs: build
  permissions:
    contents: read
    actions: read
    id-token: write
  uses: betterapps-hq/refracto-github-action/.github/workflows/review.yml@v0
  with:
    capture-on: github
    storybook-artifact: built-storybook
```

Refracto publishes the same build for dashboard previews and any parallel runners. Keep symbolic links and secrets out
of the static site.

## Choose where to capture

Managed projects always use Refracto’s workers. Self-hosters can choose `capture-on`.

| Value                    | Where the browsers and image comparison run                                                                           |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------- |
| `refracto` (recommended) | The farm configured on the dashboard. The workflow uses one GitHub runner to coordinate the farm.                     |
| `github`                 | Each GitHub runner starts the farm image locally with Docker. The reusable workflow splits large runs across runners. |
| An HTTPS origin          | Your own farm at that address, using the organization and project from the dashboard.                                 |

For GitHub, set `farm-image` to a public farm image pinned by digest to skip building it from the project's capture
image. For either remote option, give the calling job `id-token: write` alongside its read permissions. Register the
repository and project on the farm. Capture requires GitHub identity. A fork without an identity token cannot access the
project.

For a self-hosted farm, use the same Action step as managed capture. Set `dashboard` in the project config.

## A dashboard for your team

Add this separate file as `.github/workflows/refracto-publish.yml` on your default branch. The name is part of the
dashboard's authorization check. Use the name of the capture workflow under `workflows`. Use the same `folder` in both
jobs. Set `address` to `https://app.refracto.dev/projects/shop` for managed capture or use your self-hosted dashboard as
shown below. Replace `shop` with your project ID.

```yaml
name: Refracto publish

on:
  workflow_run:
    workflows: [Refracto]
    types: [requested, completed]

jobs:
  dashboard:
    permissions:
      actions: read
      contents: read
      pull-requests: write
      statuses: write
      id-token: write
    uses: betterapps-hq/refracto-github-action/.github/workflows/dashboard.yml@v0
    with:
      address: https://refracto.example.com/projects/shop
```

The publisher starts when GitHub requests the first capture, so you can open Storybook while screenshots are still being
taken. GitHub skips the `requested` event for reruns, so the publisher saves those results on `completed`. If your
publisher uses `in_progress`, change its `types` line to match the example above.

The publishing job runs trusted code from the default branch. It checks the artifacts, uploads through the dashboard API
and links the review from the pull request. GitHub issues a short-lived identity token for the project address. The
dashboard checks the repository, project folder, event and workflow identities before it opens the project's storage.
Keep bucket keys out of GitHub publishing jobs and project configuration.

Set `fork-storybooks: true` only when every preview has its own isolated origin.

## Approve a change

Open the dashboard review and approve the screenshots. Approvals and baselines stay in project storage. Approve main
before reviewing feature branches. After merging, review the new main run.

## Temporary GitHub artifacts

To override the defaults, set the repository variable `REFRACTO_ARTIFACT_DAYS` for Storybook builds and capture parts or
`REFRACTO_VERIFIED_DAYS` for verified results. Use whole days within the repository's artifact limit. The dashboard
controls how long reviews remain available.

The reusable workflow reads these variables directly. For the single-job Action, pass them in the step's environment.

```yaml
- uses: betterapps-hq/refracto-github-action@v0
  env:
    REFRACTO_ARTIFACT_DAYS: ${{ vars.REFRACTO_ARTIFACT_DAYS }}
    REFRACTO_VERIFIED_DAYS: ${{ vars.REFRACTO_VERIFIED_DAYS }}
```

## Versions

`@v0` always gets the newest version that works with the rest of version 0. A full version, such as `@v0.1.0`, never
changes.

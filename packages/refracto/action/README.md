![Refracto — Visual testing for Storybook](https://app.refracto.dev/assets/refracto-social.png)

Refracto compares Storybook screenshots with approved baselines on every pull request. Review visual changes before
merging, whether you build Storybook with Vite, webpack, or another builder.

## Set up your project

From your Git repository, run the setup wizard with Node 24 or later.

```sh
npx @better-apps/refracto-cli init
```

If the repository has several Storybooks, select one. Then choose where to take and compare screenshots in CI.

- **Refracto’s managed cloud (recommended)** generates a job that uses the GitHub Action. Sign in or enter your
  dashboard project URL when prompted.
- **GitHub Actions runners** can split captures across multiple machines using the reusable workflow. You can use this
  option without a Refracto account or dashboard.
- **Your own worker farm** uses the reusable workflow with your farm’s HTTPS address and dashboard project URL.

Review the plan and confirm. `refracto init` installs missing packages, creates `refracto.config.ts` and adds a job to
`.github/workflows/refracto.yml`. To send reviews to a dashboard, also add the
[publishing workflow](#a-dashboard-for-your-team).

For unattended setup on GitHub runners, run `npx @better-apps/refracto-cli init --yes --capture-on github`.

### Approve your first baselines

Start Docker, Podman, WSL 3, or Apple’s container tool. From the Storybook project folder, run the following commands.

```sh
npx refracto run
npx refracto open
```

Review and approve the screenshots. Commit the generated config and workflow, your package manifest and lockfile, and
the following files from `.refracto/`.

- `baselines/` holds JSON records of approved screenshot hashes and accessibility results. These stay in Git even when
  the dashboard stores the screenshots in cloud storage.
- `.gitignore` keeps screenshots, local runs, caches, and Storybook builds out of Git.
- `settings.json` is optional. Commit it if you customize the project’s checks.

### Why the generated config uses a container

`runner: containerRunner()` keeps the browser environment consistent across laptops and GitHub runners. If you omit
`runner`, Refracto uses your machine’s browsers, which can render text differently on each operating system. The
workflow’s `capture-on` setting controls where CI runs the comparisons.

## Managed capture with the GitHub Action

Choose Refracto’s managed cloud in `refracto init` to generate this workflow. Replace the example dashboard URL with
your project URL. The Action runs in the caller’s checkout on one Linux runner. The farm splits the screenshots across
its own machines.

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
        with:
          dashboard: https://app.refracto.dev/projects/shop
```

To block merges, require the job that runs the Action (`refracto` above). Add the
[separate publishing workflow](#a-dashboard-for-your-team) to send reviews to the dashboard. Neither workflow needs a
personal access token or storage keys.

## Reusable workflow for parallel GitHub runners

For a standalone project, add `.github/workflows/refracto.yml` as shown below. If you already have a standalone workflow
without `capture-on`, add `capture-on: github` under `with` before upgrading.

```yaml
name: Refracto

on:
  pull_request:
  push:
    branches: [main]
  # Lets people start a run from a dashboard, or on GitHub.
  workflow_dispatch:

permissions:
  contents: read
  actions: read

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

These settings go under `with:` on the Action step or the reusable workflow job. All of them are optional.

| Setting        | Default                    | What it does                                                                          |
| -------------- | -------------------------- | ------------------------------------------------------------------------------------- |
| `folder`       | `.`                        | The project's folder, which has `.storybook` and `refracto.config.ts` in it           |
| `install`      | `pnpm install` or `npm ci` | How to install the dependencies. Yarn and Bun need this. Later runs may skip it       |
| `before-build` | Nothing                    | What to run before the Storybook is built, such as `pnpm --filter "my-app^..." build` |
| `node-version` | `24`                       | The version of Node                                                                   |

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
    dashboard: https://app.refracto.dev/projects/shop
    storybook-dir: storybook-static
```

To share a build across jobs, upload the output in your `build` job with `actions/upload-artifact@v7`, using
`name: built-storybook` and `path: storybook-static`. Then add this job under `jobs`.

```yaml
refracto:
  needs: build
  uses: betterapps-hq/refracto-github-action/.github/workflows/review.yml@v0
  with:
    capture-on: github
    storybook-artifact: built-storybook
```

Refracto publishes the same build for dashboard previews and any parallel runners. Keep symbolic links and secrets out
of the static site.

## Choose where to capture

The optional `capture-on` input selects the compute for each project.

| Value                | Where the browsers and image comparison run                                                                           |
| -------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `refracto` (default) | The farm configured on the dashboard. The workflow uses one GitHub runner to coordinate the farm.                     |
| `github`             | Each GitHub runner starts the farm image locally with Docker. The reusable workflow splits large runs across runners. |
| An HTTPS origin      | Your own farm at that address, using the organization and project from the dashboard.                                 |

For GitHub, set `farm-image` to a public farm image pinned by digest to skip building it from the project's capture
image. For either remote option, give the calling job `id-token: write` alongside its read permissions. Register the
repository and project on the farm. Fork pull requests run on GitHub because they cannot use the farm's identity token.

```yaml
jobs:
  refracto:
    permissions:
      contents: read
      actions: read
      id-token: write
    uses: betterapps-hq/refracto-github-action/.github/workflows/review.yml@v0
    with:
      dashboard: https://refracto.example.com/projects/shop
```

## A dashboard for your team

Add this separate file as `.github/workflows/refracto-publish.yml` on your default branch. The name is part of the
dashboard's authorization check. Use the name of the capture workflow under `workflows`. Use the same `folder` in both
jobs.

```yaml
name: Refracto publish

on:
  workflow_run:
    workflows: [Refracto]
    types: [in_progress, completed]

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

The publishing job runs trusted code from the default branch. It checks the artifacts, uploads through the dashboard API
and links the review from the pull request. GitHub issues a short-lived identity token for the project address. The
dashboard checks the repository, project folder, event and workflow identities before it opens the project's storage.
Keep bucket keys out of GitHub publishing jobs and project configuration.

Set `fork-storybooks: true` only when every preview has its own isolated origin. Fork screenshots work without it.

## Approve a change

Check out the branch and run `npx refracto run`, then `npx refracto open`. Commit the changed files in
`.refracto/baselines`, and the check runs again.

## Versions

`@v0` always gets the newest version that works with the rest of version 0. A full version, such as `@v0.1.0`, never
changes.

# Refracto

Refracto takes screenshots of Storybook stories, compares them with approved images, and shows changes for review. This
workspace contains the dashboard, capture engine, CLI, container image and GitHub integrations.

## Connect a Storybook

From the Git repository that contains Storybook, run `npx @better-apps/refracto-cli init`. Select the packages you want
to test and link each to its own project ID. Choose how you want to use Refracto.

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

After signing in, run `npx refracto` to replace the project’s Storybook. CI handles comparisons separately. The CLI and
the capture workflow read the same project config. A managed project only needs
`export default { projectId: "shop123" }`. Self-hosted projects also set `dashboard` to their HTTPS origin.

See [the CLI guide](packages/refracto-cli/README.md) for publishing, project tokens and unattended setup.

## Local development

Use Node 26.15.1 from `.nvmrc` and pnpm 12.10.1. The root commands use Vite+.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Open [the dashboard demo](http://localhost:6118) to review sample changes without connecting to production. Run
`pnpm verify` for formatting, lint, type checks, Knip, [API reports](api-reports/README.md) and test coverage. Run
`pnpm build` to build the review app, CLI and dashboard. Browser tests run separately in [CI](.github/workflows/ci.yml).

## Workspace

| Folder                                                                 | Purpose                                         |
| ---------------------------------------------------------------------- | ----------------------------------------------- |
| [apps/dashboard](apps/dashboard/README.md)                             | Hosted dashboard settings and deployment        |
| [packages/refracto](packages/refracto/README.md)                       | Capture, comparison, review UI and project API  |
| [packages/refracto-cli](packages/refracto-cli/README.md)               | CLI and project setup                           |
| [packages/refracto-container](packages/refracto-container/README.md)   | Reproducible browser image                      |
| [packages/refracto-cloudflare](packages/refracto-cloudflare/README.md) | Dashboard API, storage and optional worker farm |
| [packages/refracto/action](packages/refracto/action/README.md)         | GitHub Action and reusable workflows            |
| [internal](internal)                                                   | Shared TypeScript and lint configuration        |

## Releases and hosting

[Repository setup](docs/repository.md) covers the first release, screenshot checks and deployment. Use `pnpm change` to
record changes for Beachball. `pnpm guidance:check` checks the shared Playbook. Run `pnpm guidance:sync` to regenerate
its files, or `pnpm guidance:update` to update the dependency and sync it.

See [LICENSE](LICENSE) for the terms that apply to the dashboard, packages, enterprise features and tooling.

## Azure DevOps

[Set up Azure Pipelines and require visual review in Azure Repos](packages/refracto/action/azure/overview.md). In an
Azure Repos checkout, `refracto init` writes `azure-pipelines-refracto.yml` for each selected Storybook. Use
`--dashboard https://your-dashboard.example --capture-on azure` for self-hosted agent captures.

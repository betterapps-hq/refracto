# Refracto

Refracto takes screenshots of Storybook stories, compares them with approved images, and shows changes for review. This
workspace contains the dashboard, capture engine, CLI, container image and GitHub integrations.

## Local development

Use Node 26.15.1 from `.nvmrc` and pnpm 12.10.1. The root commands use Vite+.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Open [the dashboard demo](http://localhost:6118) to review sample changes without connecting to production. Run
`pnpm verify` for formatting, lint, type checks, Knip and test coverage. Run `pnpm build` to build the review app, CLI
and dashboard. Browser tests run separately in [CI](.github/workflows/ci.yml).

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

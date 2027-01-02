# Reviewing public API changes

Run `pnpm check:api` from the repository root to compare the current code with these reports. The same check runs in
`pnpm verify` and required CI. A changed, missing or obsolete report fails verification.

For an intentional change, run `pnpm api:update`, review the diff and include the affected reports with the code. Remove
the report for a deleted entry point after confirming the removal. Add a Beachball change file for affected published
packages.

- API Extractor reads fresh declarations for the core, container and Cloudflare packages. Each public entry point,
  including expanded wildcard exports, has a Markdown report. Cloudflare bundles use the corresponding TypeScript
  source. Machine-readable models and an index are written to `dist/api-models`.
- The [command report](better-apps-refracto-cli.commands.json) records the CLI command tree, options, defaults and
  container commands. The CLI publishes a binary without a public TypeScript entry point.
- The [dashboard](better-apps-refracto-dashboard.openapi.json) and
  [capture farm](better-apps-refracto-farm.openapi.json) reports describe HTTP resources in OpenAPI 3.1. Review routes
  come from the request handler. Publishing and farm operations are listed in [resources.ts](../tools/api/resources.ts)
  with schemas from the validators and TypeScript contracts. Update that list when changing those routes. Internal
  worker messages, browser pages and sign-in redirects are outside these reports.

Reports record changes to the interface. Keep behavioral tests for authorization, stream ordering and storage rules that
JSON Schema cannot express. See the [project API](../packages/refracto/docs/project-api.md) for the upload sequence.

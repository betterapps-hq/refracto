# Repository setup

The product repository is `betterapps-hq/refracto`. The public GitHub Action has a separate repository,
`betterapps-hq/refracto-github-action`. Customers pin that repository in their workflows.

## Capture and review

Register the new repository with the GitHub App and the dashboard. A new repository has a different GitHub ID.
Use the project URLs for `packages/refracto` and `packages/refracto-cli` as `REFRACTO_ADDRESS` and
`REFRACTO_CLI_ADDRESS`. Set `REFRACTO_FARM` before deploying the hosted dashboard.
The [review workflow](../.github/workflows/refracto.yml) uses the farm by default.
Set `REFRACTO_CAPTURE_ON` to `github` for GitHub runners. The separate publisher authenticates to the dashboard
with GitHub OIDC. It needs no bucket keys.

[Dashboard setup](../apps/dashboard/README.md) covers the `refracto` environment and deployment token.
Keep [storage maintenance](../packages/refracto-cloudflare/retention.md) disabled until the new repository and
its storage settings have been checked.

## Publish

Run [Package publication](../.github/workflows/release.yml) on `main`. The `release` environment is limited to that branch.

- `preview` is the default. It installs the three tarballs in a test project, runs the generated Action against a
  prebuilt Storybook, previews the Beachball versions and tests the Git push with `--dry-run`.
- `publish` checks Action access and the capture image, publishes to npm through Beachball, then pushes the Action
  and both reusable workflows to `betterapps-hq/refracto-github-action`. The exact tag (for example `v0.1.0`)
  stays fixed. The major tag (`v0`) moves with each release.
- `action` retries the Action publication for the version already on npm. To retry only the GitHub release record,
  run **Release the Action** in the Action repository with the exact tag.

For changes to the Action or reusable workflows, include a change file for `@better-apps/refracto`.
To inspect the exported files locally, run `node packages/refracto/action/publishAction.ts --export <new-directory>`.

### Release settings

1. Store the private half of a write-enabled deploy key for the Action repository as `REFRACTO_ACTION_DEPLOY_KEY`
   in the product repository’s `release` environment. Customers need no release credentials.
2. Configure [npm trusted publishing](https://docs.npmjs.com/trusted-publishers/) for `@better-apps/refracto`,
   `@better-apps/refracto-cli` and `@better-apps/refracto-container`. In each package’s settings, allow
   `npm publish` from GitHub Actions in `betterapps-hq/refracto`, workflow `release.yml`, environment `release`.
   The npm CLI uses the job’s OIDC identity. Beachball pushes the version commit and tags with the GitHub workflow
   token. If branch rules require separate push access, configure `RELEASE_TOKEN`.
3. After changes to the capture image, run [Refracto image](../.github/workflows/refracto-image.yml), make the GHCR
   package public and record the printed digest in [publishedImage.ts](../packages/refracto-container/src/publishedImage.ts).

[GitHub Marketplace listing](https://docs.github.com/en/actions/how-tos/create-and-publish-actions/publish-in-github-marketplace)
is optional.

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

- `preview` bumps versions locally, installs the four packed packages in a test project, runs the generated Action
  against a prebuilt Storybook and dry-runs both npm publication and the Action push. It changes no remote refs.
- `prepare` runs the same checks and opens a `release/versions-…` pull request with the version bumps and changelogs.
  If GitHub pauses checks on the bot's PR, select **Approve workflows to run**. Review the versions and wait for
  **Refracto review** before merging. Use a merge commit or squash merge.
- Merging the version PR on `main` triggers publication. The workflow verifies the merged PR, builds and tests
  the reviewed tarballs, publishes changed packages with npm trusted publishing, and pushes only the package tags.
  Once the npm downloads work, the Action repository gets the exact version tag and the moving major tag.
- If publication stops partway through, rerun that job before merging more changes. Already published versions
  are skipped. Use `action` to retry only the Action for the version on `main`. To retry only the GitHub release
  record, run **Release the Action** in the Action repository with the exact tag.

For changes to the Action or reusable workflows, include a change file for `@better-apps/refracto`.
To inspect the exported files locally, run `node packages/refracto/action/publishAction.ts --export <new-directory>`.

### Release settings

1. Store the private half of a write-enabled deploy key for the Action repository as `REFRACTO_ACTION_DEPLOY_KEY`
   in the product repository’s `release` environment. Customers need no release credentials.
2. Configure [npm trusted publishing](https://docs.npmjs.com/trusted-publishers/) for `@better-apps/refracto`,
   `@better-apps/refracto-cli`, `@better-apps/refracto-container` and `@better-apps/refracto-cloudflare`. In each package’s settings, allow
   `npm publish` from GitHub Actions in `betterapps-hq/refracto`, workflow `release.yml`, environment `release`.
   The npm CLI uses the job’s OIDC identity. Allow GitHub Actions to create pull requests in repository settings.
   Keep the required review check enabled. The workflow needs no direct push access to `main`.
3. After changes to the capture image, run [Refracto image](../.github/workflows/refracto-image.yml), make the GHCR
   package public and record the printed digest in [publishedImage.ts](../packages/refracto-container/src/publishedImage.ts).

[GitHub Marketplace listing](https://docs.github.com/en/actions/how-tos/create-and-publish-actions/publish-in-github-marketplace)
is optional.

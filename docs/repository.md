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

1. Run [Refracto image](../.github/workflows/refracto-image.yml) on the new repository. Make the GHCR package
   readable by consumers. Record the printed image name and digest in
   [publishedImage.ts](../packages/refracto-container/src/publishedImage.ts). Until then the CLI builds locally.
2. Run [Package publication](../.github/workflows/release.yml) after setting `NPM_TOKEN` and configuring access
   for Beachball to push version bumps and tags. Protected branches may require `RELEASE_TOKEN`.
3. To release the Action independently, run
   `node packages/refracto/action/publishAction.ts --export <new-directory>`. Commit the exported files to the
   Action repository. Tag the exact release and update its major tag, for example `v0.1.0` and `v0`.
   Marketplace listing is optional. Follow [GitHub’s publishing instructions](https://docs.github.com/en/actions/how-tos/create-and-publish-actions/publish-in-github-marketplace).
4. For automatic copying during npm publication, set `REFRACTO_ACTION_REPOSITORY` and grant the publishing workflow
   access to the Action repository through `REFRACTO_ACTION_TOKEN`. Limit that access to contents and workflows
   in the destination repository. These settings belong to the maintainer.

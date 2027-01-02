# Azure DevOps extension

[Customer setup](overview.md) covers managed projects and standalone captures. The public extension is
[BetterApps.refracto](https://marketplace.visualstudio.com/items?itemName=BetterApps.refracto) with task `Refracto@0`.
The private preview uses `BetterApps.refracto-dev` and `RefractoDev@0`, with a separate task ID.

## Package the extension

From the repository root, choose `public` or `private`. The packaging step includes Microsoft's SDK for the project
settings page. Capture jobs run the Node task separately and can't use the administrator's session.

```sh
node packages/refracto/action/azure/package.mjs public
cd dist/azure/public
npm exec --yes --package=tfx-cli@0.24.2 -- tfx extension create --manifest-globs vss-extension.json --output-path ../../refracto.vsix
```

Increment both manifest versions for an update and keep each GUID stable.

## Validate a release

Run the example with a fresh build, then with the same prebuilt Storybook. Check the image and report in the optional
artifact. Verify that a broken story fails the step. Use an isolated project for pull requests. Follow the
[Azure Repos setup](review.md) to test required review, approval, withdrawal and a new iteration. Compare the merged
matrix report with the Storybook index.

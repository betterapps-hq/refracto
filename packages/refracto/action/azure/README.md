# Azure DevOps extension

[Run the private preview](overview.md) in an Azure Pipeline. The development extension has its own ID
(`BetterApps.refracto-dev`) and task name (`RefractoDev@0`) so installations won't conflict with a public release.

## Package the extension

Run from this directory with Node 26. The task uses Node's built-in modules. Only the files listed in the extension
manifest belong in the VSIX.

```sh
mkdir -p ../../../../dist
npm exec --yes --package=tfx-cli@0.24.2 -- tfx extension create --manifest-globs vss-extension.json --output-path ../../../../dist/refracto-dev.vsix
```

For an update, increment both the extension and task versions. Keep the task GUID stable. Upload the VSIX under the
Better Apps publisher as a private Azure DevOps extension. Share it with a test organization and install it there before
running the example pipeline.

## Validate a release

Run the example with a fresh build, then with the same prebuilt Storybook. Check the image and report in the optional
artifact. Verify that a broken story fails the step. Use an isolated project for pull requests. Follow the
[Azure Repos setup](review.md) to test required review, approval, withdrawal and a new iteration. Compare the merged
matrix report with the Storybook index.

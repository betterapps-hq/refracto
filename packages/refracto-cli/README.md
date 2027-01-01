# Refracto's command line

The `refracto` command, for people, scripts, and agents. It captures and reviews the stories of a project with
[Refracto](../refracto/README.md).

## Install it

To [set up a project](#add-refracto-to-a-repository), run the wizard from your Git repository.

```sh
npx @better-apps/refracto-cli init
```

Use `npx refracto --help` to see commands. The [engine guide](../refracto/README.md#commands) covers the full CLI.

| Command                                                       | What it does                                                                                 |
| ------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `refracto diff <before> <after>`                              | Compares any two PNG files, and saves a picture with the changes in red                      |
| `refracto init`                                               | [Adds Refracto to a repository](#add-refracto-to-a-repository)                               |
| `refracto login`                                              | [Signs in to the dashboard](../refracto/README.md#sign-in-from-a-terminal) with your browser |
| `refracto logout`                                             | Signs out on this computer                                                                   |
| `refracto whoami`                                             | Says who is signed in                                                                        |
| `refracto connect`                                            | [Connects your GitHub account](../refracto/README.md#connect-github), so you can approve     |
| `refracto runs`                                               | [Lists the runs in the dashboard](../refracto/README.md#see-the-runs-in-the-dashboard)       |
| `refracto runs start`, `refracto runs again`                  | [Starts a run](../refracto/README.md#start-a-run) on GitHub                                  |
| `refracto settings`                                           | [Shows or changes what runs let pass](../refracto/README.md#choose-what-runs-let-pass)       |
| `refracto status --run <run>`                                 | [Says how one of them stands](../refracto/README.md#see-one-run-of-the-dashboard)            |
| `refracto approve`, `reject`, `ignore`, `flaky`, with `--run` | [Decide on one of them](../refracto/README.md#decide-on-a-run-of-the-dashboard)              |
| `refracto comments`                                           | [Read and answer comments on a run](../refracto/README.md#comment-on-a-run)                  |
| `refracto reviewers`                                          | [See who reviews a run, and ask people](../refracto/README.md#ask-people-to-review-a-run)    |
| `refracto notifications`                                      | [Lists what reached you](../refracto/README.md#read-your-notifications)                      |

## Add Refracto to a repository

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

In `.github/workflows/refracto-publish.yml`, use `types: [requested, completed]` under `workflow_run`. This starts one
publisher per project when GitHub requests the first capture or finishes a rerun. If you set up Refracto earlier,
replace `in_progress` with `requested` in that file.

### Unattended setup

Use one command per Storybook. Replace `shop123` with the project ID from the dashboard.

```sh
npx @better-apps/refracto-cli init --yes --project-id shop123
npx @better-apps/refracto-cli init --yes --project-id shop123 --dashboard https://review.example.com
npx @better-apps/refracto-cli init --yes --project-id shop123 --dashboard https://review.example.com --capture-on github
```

## Publish Storybook

Sign in once with `npx refracto login`. For self-hosting, use `npx refracto login --address https://review.example.com`.
Run `npx refracto` to publish the current working tree, including uncommitted changes. This replaces the site everyone
sees at `/projects/<projectId>/storybooks/production/`. The previous site stays available until the upload completes.
Publishing uses no capture workers and creates no run. CI handles screenshots and approvals.

From the repository root, the command publishes each configured Storybook. Inside a package it publishes just that
package. Use `--cwd apps/shop` to select one package from the root. Supply a prebuilt directory to skip the build.

```sh
npx refracto
npx refracto --storybook-dir storybook-static
npx refracto open --storybook
```

The CLI and GitHub capture job both use `projectId` and the optional `dashboard` from the project config. Use
`--project-id` or `--dashboard` to override a setting for a single publish. To move a project, also update the trusted
publisher’s `address` in `.github/workflows/refracto-publish.yml`.

## Project upload token

For unattended uploads outside GitHub Actions, open **Settings > Project** and select **Create token** under
**Storybook**, or run `npx refracto token`. Both require review access. Copy the token before closing the dialog. Save
it as `REFRACTO_PROJECT_TOKEN` in your CI secret store. For self-hosting, also set `REFRACTO_DASHBOARD` to your
dashboard’s HTTPS origin. Then run `npx refracto`. The token only authorizes publishing the project’s Storybook. Use
`--cwd` to select the matching package in a monorepo.

Keep the public `projectId` in version control. Never commit the token or pass it on the command line. Anyone with a
copy can replace the project’s Storybook. Choose **Revoke token** and confirm, or run `npx refracto token --revoke`.
Uploads using that token stop working immediately. The published Storybook stays online. GitHub Actions uses OIDC and
does not need this token.

## Its screens

`src/screens` holds the functions that draw what people see. The command prints the text of such a function, and a story
shows the same text in a real terminal in the browser. Refracto takes pictures of these stories, as it does for any
other Storybook, so a changed screen needs an approval. `pnpm storybook` shows them.

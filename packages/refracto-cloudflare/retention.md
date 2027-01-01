# PR storage and compression

The trusted publisher uses `projectFiles` to scope writes and deletions to one project. Each PR points to its latest
working Storybook. The publisher stores each distinct asset once per project, even when two files have different names.
It publishes a manifest mapping paths to hashes after all assets arrive, then removes manifests beyond the configured
limit. A late upload cannot replace a newer deployment. A failed build leaves the previous link working. A historical
link never opens the wrong revision. Runs without a verified PR number stay outside PR cleanup.

Files are hashed before compression. Each upload checks the project's asset list, so a missing asset is uploaded again.
The existing maintenance job removes unreferenced assets during its quiet window after rechecking the manifests.

## Retention

The [maintenance workflow](../../.github/workflows/refracto-retention.yml) runs on main only when `REFRACTO_PRUNE` is
set to `true`. Changing a limit does not enable scheduled deletion. Set repository variables in GitHub Actions or pass
environment variables to a self-hosted process. [RetentionPolicy](../refracto/src/retentionPolicy.ts) defines and
validates all limits. Read them with `RetentionPolicy.fromEnvironment(process.env).limits`. An empty variable uses the
default. All values are whole numbers.

| Variable                       | Policy field        | What it controls                                                    |
| ------------------------------ | ------------------- | ------------------------------------------------------------------- |
| `REFRACTO_RETENTION_DAYS`      | `historyDays`       | Days to keep older open PR runs from their start time.              |
| `REFRACTO_OPEN_PR_RUNS`        | `openRuns`          | Minimum number of recent complete runs to protect per open PR.      |
| `REFRACTO_OPEN_PR_PREVIEWS`    | `openPreviews`      | Number of recent working Storybook previews to keep per open PR.    |
| `REFRACTO_CLOSED_PR_DAYS`      | `closedDays`        | Days to keep reports and screenshots after closing or merging a PR. |
| `REFRACTO_CLOSED_PREVIEW_DAYS` | `closedPreviewDays` | Days to keep PR Storybooks after closing or merging.                |
| `REFRACTO_ARTIFACT_DAYS`       | `artifactDays`      | Days GitHub keeps temporary Storybook and capture artifacts.        |
| `REFRACTO_VERIFIED_DAYS`       | `verifiedDays`      | Days GitHub keeps verified capture results for reuse.               |

The two closed PR limits allow zero for removal at the next cleanup. Other limits must be positive. GitHub artifact
limits apply in the repository running the Action or reusable workflow and must fit its artifact policy. They apply even
when scheduled R2 cleanup is off.

Set `REFRACTO_OPEN_PR_PREVIEWS` on both the dashboard and the maintenance job. Redeploy the dashboard after changing it.
Publishing retires older manifests as soon as a new preview succeeds. The most recent working preview and its run
survive failed uploads. A closed PR preview keeps its backing run until the preview expires.

- For merged PRs, keep run history until main has a complete run for the exact merge commit.
- Keep main runs, approved baseline files and images they name. Images and result pages are shared by hash. Only delete
  files belonging to expired runs once no retained run or main baseline needs them.
- Before removing a run, save an `audit/<PR>/<run>.json` record if it has new, changed or removed visuals. It records
  the commit author, story and mode, before and after hashes, decisions and available reviewers. A run-level review is
  distinct from a person's explicit decision on an image. Author information identifies the tested commit. It cannot
  prove who first introduced a regression. Unreferenced candidate images can expire. Audit records have no automatic
  expiration.

Use the job only with a single publisher and a quiet maintenance window. It checks the capture and publishing workflows,
run versions and PR closure before deletion. External writers need separate coordination. Keep the R2 credentials in the
trusted job. The dashboard's database summaries and GitHub Actions artifacts and caches have separate lifetimes.

## Differences

Runs store the comparison result, changed pixel count, regions, and the inputs needed to recreate a difference. The
browser draws the overlay from the two pictures at the selected sensitivity. The CLI uses the same comparator as CI and
generates a local `difference.png` only for a view or export that needs it. The original CI verdict stays in the run.
Losing a generated difference never forces a new capture.

## Compression

The publisher gzips immutable Storybook text, JSON and SVG files before uploading them to R2. Files smaller than 1 KiB
or saving at most 128 bytes stay as they are. Readers restore the original bytes. Compression runs once during
publication. The retention job never rewrites files. Screenshot reuse checks use the stored hash without downloading the
image.

When a run publishes to an object store from `main` or `master`, the publisher checks the approved hashes in the
baseline manifest. It encodes new approved pictures and their masked copies using lossless WebP, effort 1 and
quality 56. This setting controls compression work. It preserves the exact pixels, including transparent colors. An
image stays PNG if WebP would be larger or either dimension exceeds 16,383 pixels.

A PR capture stays PNG until it becomes a main baseline. If the merge reuses it, the publisher replaces the stored PNG
conditionally under the original hash. Every reference still identifies the same pixels. The farm image decodes WebP
directly with libwebp, while the standalone CLI uses Sharp and exports PNG files. Rebuild the farm image when installing
this decoder. No scheduled job converts screenshots.

The GitHub Actions publisher runs up to four conversions concurrently. On Linux x64 it uses libpng and libwebp 1.6.0
directly on background threads. The npm package includes the Node-API addon. The host needs the libpng 16 runtime. Other
platforms and source checkouts without a native build use Sharp with the same settings.

To build the encoder from source on Linux x64, install a C compiler, Node headers, pkg-config and libpng development
headers. Run `bash packages/refracto/native/build.sh` from the repository root. The script verifies the pinned libwebp
archive and places the addon in `packages/refracto/dist/native`. No compiler runs during package installation.

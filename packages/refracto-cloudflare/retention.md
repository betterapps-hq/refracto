# PR storage and compression

The trusted publisher uses `projectFiles` to scope writes and deletions to one project. Each PR points to its latest
working Storybook. The publisher stores each distinct asset once per project, even when two files have different names.
It publishes a manifest mapping paths to hashes after all assets arrive, then removes the previous PR manifest. A late
upload cannot replace a newer deployment. A failed build leaves the previous link working. A historical link never opens
the wrong revision. Runs without a verified PR number stay outside PR cleanup.

Files are hashed before compression. Each upload checks the project's asset list, so a missing asset is uploaded again.
The existing maintenance job removes unreferenced assets during its quiet window after rechecking the manifests.

## Retention

The [maintenance workflow](../../.github/workflows/refracto-retention.yml) runs on main only when `REFRACTO_PRUNE` is
set to `true`. Changing a limit does not enable scheduled deletion. Set repository variables in GitHub Actions or pass
environment variables to a self-hosted process. [RetentionPolicy](../refracto/src/retentionPolicy.ts) defines and
validates all limits. Read them with `RetentionPolicy.fromEnvironment(process.env).limits`. An empty variable uses the
default. All values are whole numbers.

| Variable                       | Policy field        | What it controls                                               |
| ------------------------------ | ------------------- | -------------------------------------------------------------- |
| `REFRACTO_HISTORY_MONTHS`      | `historyMonths`     | Calendar months to keep run metadata and approval history.     |
| `REFRACTO_RETENTION_DAYS`      | `historyDays`       | Days to keep older screenshots on open PRs.                    |
| `REFRACTO_OPEN_PR_RUNS`        | `openRuns`          | Minimum number of recent complete runs to protect per open PR. |
| `REFRACTO_CLOSED_PR_DAYS`      | `closedDays`        | Days to keep screenshots after closing or merging a PR.        |
| `REFRACTO_CLOSED_PREVIEW_DAYS` | `closedPreviewDays` | Days to keep PR Storybooks after closing or merging.           |
| `REFRACTO_ARTIFACT_DAYS`       | `artifactDays`      | Days GitHub keeps temporary Storybook and capture artifacts.   |
| `REFRACTO_VERIFIED_DAYS`       | `verifiedDays`      | Days GitHub keeps verified capture results for reuse.          |

The two closed PR limits allow zero for removal at the next cleanup. Other limits must be positive. GitHub artifact
limits apply in the repository running the Action or reusable workflow and must fit its artifact policy. They apply even
when scheduled R2 cleanup is off.

By default the dashboard keeps runs, reviewer names, decisions and timestamps for 12 calendar months from the run's
start time. At expiry, maintenance removes the record, its indexes, unshared result pages and cached database rows. The
latest complete run and the run behind the working preview of an open PR stay available even after that deadline.

- An open PR has one Storybook. A successful upload immediately replaces the previous preview. Failed or late uploads
  leave the newest working preview in place.
- The latest complete run keeps its screenshots. Older open PR captures expire after 30 days from each run's start.
- At the next cleanup after merge or closure, the PR preview and unshared screenshots expire. The run and its review
  remain in the dashboard until the history deadline.
- Baseline manifests and the images they reference never expire. Other retained runs also protect shared images. The
  project's stable Storybook is independent of PR cleanup.

After a project moves, cleanup still checks each PR in its original GitHub repository. If GitHub cannot confirm a PR's
state, cleanup stops before deleting files for that project.

Run maintenance only during a quiet window with one publisher. It rechecks active workflows, PR state, stored runs and
baseline versions before deleting files. The hosted job uses the dashboard's Cloudflare environment to clear outdated D1
cache entries and scoped bucket credentials to remove expired objects. It stays off until explicitly enabled.

For this repository's maintenance workflow, set `REFRACTO_R2_BUCKET` to the bucket name. In the `refracto` environment,
restrict deployments to `main` and store `REFRACTO_R2_ACCESS_KEY_ID` and `REFRACTO_R2_SECRET_ACCESS_KEY` from a token
with object read and write access to that bucket only. The job also uses the deployment secrets `REFRACTO_R2_ACCOUNT_ID`
and `REFRACTO_CLOUDFLARE_API_TOKEN` for D1.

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

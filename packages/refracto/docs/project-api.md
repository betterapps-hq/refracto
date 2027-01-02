# Project API

Start each request at `https://<dashboard>/api/projects/<id>`. A single-project dashboard also accepts its configured
project at `/api`. Browser links, the project address in CI and the identity token audience stay at `/projects/<id>`
or the dashboard origin. Upgrade the dashboard, CLI and workflows together. The former publishing routes are removed.

## Capture and publishing

CI sends a bearer proof for the linked repository and a `folder` query parameter with the project's repository-relative
path. Use an empty value at the root. The dashboard checks repository identity and folder before opening storage.
Capture jobs can read capture settings, baseline snapshots and individual images. A trusted publishing job handles writes.

| Method | Resource | Purpose |
| --- | --- | --- |
| GET | `/capture-config` | Read the farm address and project identifiers. |
| GET | `/baselines?branch=...` | Read approved snapshots for a branch. A new branch starts with main. |
| GET | `/images`, `/storybook/assets` | List hashes. Page with `limit` (up to 1,000) and the last hash as `after`. |
| GET, HEAD, PUT | `/images/{hash}`, `/images/{hash}/preview` | Read, check or upload image bytes. Use the original PNG hash. |
| PUT | `/storybook/assets/{hash}` | Upload a content-addressed CI asset. |
| GET, PUT | `/runs/{id}/progress` | Read or update capture progress. |
| POST | `/runs` | Create a completed run. A duplicate ID returns 409. |
| GET | `/runs/{id}/results` | Stream the saved results for a publishing retry. |
| HEAD, PUT | `/runs/{id}/storybook` | Check or publish a run's Storybook manifest. |
| PUT | `/pull-requests/{number}/storybook` | Select the current preview with a JSON body such as `{"runId":"..."}`. |

Send each Storybook asset with its file media type and the SHA-256 hash of the original bytes. Azure imports infer the
type from the manifest. The dashboard checks the hash before storage. The shared storage codec uses gzip for immutable
text, JSON and SVG files of at least 1 KiB when it saves more than 128 bytes. Store the returned `refracto=gzip`
custom metadata with the object and decode it before serving the file. The manifest and deduplication keys always use
the original hash.

Run transfers use `application/x-ndjson`. Send a run header with an empty results array, then run slices in story key
order, then a final line such as `{"count":42}` with the total result count. The dashboard validates incoming slices,
creates its own indexes and returns 201 with the run location. CI cannot submit approval decisions in this stream.

## Dashboard and CLI

With a reviewer session, use `GET /runs` and `GET /runs/{id}` to read reviews. Submit a decision with
`POST /runs/{id}/review` and withdraw it with `DELETE /runs/{id}/review`.

To publish the project's stable Storybook, request `POST /storybook/sessions` with a signed-in account or project upload
token. Use the returned session key as the bearer token for `PUT /storybook/assets/{hash}` and finally `PUT /storybook`.
The manifest maps filenames to uploaded hashes. If another upload won the race, start a new session after the 409.
Publishing the stable Storybook creates no comparison run.

## Azure Repos

Configure the [Azure service hook](../action/azure/review.md) to send a build completion event to
`POST /api/projects/{projectId}/azure-devops/builds`. Authenticate with HTTP Basic using the dashboard's hook
credentials. Only the build ID is used to retrieve the PR and artifact from Azure. The dashboard returns 202 once it saves the job.
Retry a 503 with the same event. The dashboard checks the current PR before importing a build. It ignores superseded
builds and reports failed builds directly on the PR. Dashboard review and withdrawal use the run resources above.

Use `GET /api/projects/{projectId}/azure-devops/builds/{buildId}` to redirect to the published review. It returns 404 until the dashboard has imported the report. Normal dashboard permissions apply to the review.

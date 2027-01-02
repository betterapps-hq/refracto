# Require visual review in Azure Repos

Use a dedicated Refracto project for one repository and validation pipeline. On the managed dashboard, organization
admins and reviewers with access to the linked project can approve changes. Reviewers sign in to Refracto. Viewers,
project guests and people with only Azure repository access cannot approve.

For managed hosting, follow [Connect a managed project](overview.md#connect-a-managed-project). The extension checks the
existing hook and policies before it creates missing ones. If an existing policy conflicts, review its settings in
Azure.

## Connect a self-hosted dashboard

Keep the one-minute scheduled trigger in the dashboard configuration. The hook saves the project and build IDs in the
existing bucket before it returns 202. The dashboard starts the import immediately. The schedule retries interrupted
imports. After eight failed attempts, inspect the Worker logs and the `azure-failed/` entry, correct the cause and
redeliver the build event in Azure DevOps. No additional queue service is required.

Run
`npx @better-apps/refracto-cli init --yes --project-id shop --dashboard https://review.example.com --capture-on azure`
from the Azure Repos checkout to capture on agents. For your own farm, omit `--capture-on azure`. Set a secret pipeline
variable `REFRACTO_AZURE_CAPTURE` to JSON containing the farm’s HTTPS `address`, `organization`, `project` and `key`.
Use the same project ID as the dashboard. Generate the private farm key as `rfc_` followed by 32 random bytes encoded as
base64url, and save it as `KEY` on the farm. Use a dedicated farm for trusted builds because this key can use every
project on that farm.

Save `AZURE_DEVOPS` as a **dashboard Worker secret** containing one JSON object. Replace the example values. Keep both
credentials out of the pipeline, repository and logs.

```json
{
  "projectId": "shop",
  "organization": "contoso",
  "project": "Store",
  "repository": "e4c6d571-7205-4dff-96d9-f5e14bd04db4",
  "pipeline": 8,
  "publisherId": "3a23f14b-0fc3-4621-a7ae-dfe93b826010",
  "targetBranch": "main",
  "artifact": "refracto",
  "token": "<Azure DevOps personal access token>",
  "hookSecret": "<independent random webhook password>"
}
```

`projectId` identifies the dashboard project. Use the Azure organization and project names, repository GUID, pipeline
definition ID and the Azure identity GUID of the account that owns the token. Grant that account access to read builds
and artifacts, read the repository, post PR statuses and contribute to pull requests. Use a dedicated identity without
policy bypass. Rotate the token before expiry.

## Configure Azure DevOps

1. Use the [capture task](overview.md) in a validation pipeline. Publish the single final report and images as a
   Pipeline Artifact named `refracto`. Keep the pipeline definition and artifact production under trusted control. A
   contributor who controls what gets captured could substitute screenshots.
2. In **Project settings → Service hooks**, add a
   [web hook](https://learn.microsoft.com/en-us/azure/devops/service-hooks/events?view=azure-devops#build-completed) for
   **Build completed**. Filter by this pipeline and include all outcomes. Send the resource ID to
   `https://<dashboard>/api/projects/<projectId>/azure-devops/builds` over HTTPS with Basic username `refracto` and
   password `hookSecret`. Use the project path even on a single-project dashboard.
3. In the target branch policies, require automatic **Build validation** for the pipeline. Run a test PR to register the
   status context. Add a
   [required status check](https://learn.microsoft.com/en-us/azure/devops/repos/git/pr-status-policy?view=azure-devops)
   for genre `Refracto` and name `review`. Set **Default display name** to **Refracto screenshots**. Select the
   publisher as the authorized identity. Apply the policy immediately and reset it whenever the source branch changes.
   Require both policies before merging.

## Verify the gate

Change one story and open a PR. The dashboard checks the build, source and merge commits, latest iteration and latest
validation build with Azure. It reads the artifact from that build, checks image hashes and compares with approved
baselines in storage. The report cannot supply an approval. The first capture needs review if there is no approved
baseline.

The check links to the dashboard run once it has results. Refracto posts its first comment only when it can show
screenshot counts and a link to the saved run. The card shows the review status and commit. While review is pending, the
table shows up to three stories with previews. Select a preview to open that comparison. Other stories appear in a
compact list. A failed build with no review leaves the thread alone.

Follow the link in the Refracto comment to approve the change. The status should succeed and the same comment should
update. Withdraw the approval and check that the status returns to pending. Push a commit and confirm the policy waits
for the new iteration. A failed build or missing artifact must keep the PR blocked.

If delivery fails, check the service hook history and retry the same build event. Replaying it uses the saved review. A
superseded build cannot approve a later iteration. Only the dashboard writes PR status and updates its own comment. Set
the task’s `projectUrl` to the dashboard project address to print a link that opens this exact review after publication.

## Plan for large reports

The matrix distributes capture work. The dashboard imports one combined report. It skips images already in storage,
fetches small changes as individual files and streams one Azure ZIP for larger imports. Only PNGs listed in the report
are read, and each new image must match its hash. No extraction directory is required.

Each stored screenshot still takes storage operations. Check the
[Worker limits](https://developers.cloudflare.com/workers/platform/limits/#subrequests) and service hook history when
sizing a dashboard for large projects.

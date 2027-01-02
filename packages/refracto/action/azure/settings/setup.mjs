const BUILD = "0609b952-1397-4640-95ec-e00a01b2c241"
const STATUS = "cbdc66da-9728-4af8-aada-9a5a32e4a226"
const guid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i

/** All requests stay on the signed-in organization's API. Never use a host from pasted settings. */
export function azureApi(organization, authorize) {
  if (!/^[a-z0-9-]+$/i.test(organization)) {
    throw new Error("Open a project in Azure DevOps Services.")
  }

  return async (path, body) => {
    const response = await fetch(
      "https://dev.azure.com/" + organization + "/" + path + (path.includes("?") ? "&" : "?") + "api-version=7.1",
      {
        method: body ? "POST" : "GET",
        redirect: "error",
        headers: {
          Authorization: "Bearer " + (await authorize()),
          "Content-Type": "application/json",
          Accept: "application/json",
          "X-VSS-ForceMsaPassThrough": "true",
          "X-TFS-FedAuthRedirect": "Suppress"
        },
        ...(body && { body: JSON.stringify(body) })
      }
    )

    if (!response.ok) {
      throw new Error(
        "Azure DevOps returned HTTP " + response.status + ". Check your project permissions and try again."
      )
    }

    return response.json()
  }
}

export async function planSetup({ organization, project }, settings, api) {
  const { repository, pipeline, publisherId, hookSecret, targetBranch, projectId, dashboard } = settings

  if (
    settings.organization?.toLowerCase() !== organization.toLowerCase() ||
    settings.project?.toLowerCase() !== project.id.toLowerCase() ||
    !guid.test(project.id) ||
    !guid.test(repository) ||
    !guid.test(publisherId) ||
    !Number.isSafeInteger(pipeline) ||
    pipeline < 1 ||
    !/^[a-z0-9]{1,20}$/.test(projectId) ||
    !/^[\w-]{32,128}$/.test(hookSecret) ||
    !/^[\w.-]+(?:\/[\w.-]+)*$/.test(targetBranch) ||
    !dashboard.startsWith("https://") ||
    new URL(dashboard).origin !== dashboard
  ) {
    throw new Error("Copy the connection settings for this Azure project from Refracto.")
  }

  const root = project.id + "/_apis/"
  const hooks = "_apis/hooks/subscriptions"
  const policies = root + "policy/configurations"
  const definition = await api(root + "build/definitions/" + pipeline)

  if (
    definition.repository?.id !== repository ||
    definition.repository?.type !== "TfsGit" ||
    definition.id !== pipeline
  ) {
    throw new Error("This pipeline does not build the connected repository.")
  }

  const refName = "refs/heads/" + targetBranch
  const scope = [{ repositoryId: repository, refName, matchKind: "Exact" }]
  const url = dashboard + "/api/projects/" + projectId + "/azure-devops/builds"
  const subscriptions = await api(hooks + "?publisherId=tfs&eventType=build.complete")
  const branch = await api(policies + "?repositoryId=" + repository + "&refName=" + encodeURIComponent(refName))
  const changes = []

  const existing = subscriptions.value.find(
    (h) => h.consumerInputs?.url === url && h.publisherInputs?.projectId === project.id
  )

  if (
    existing &&
    (existing.status !== "enabled" ||
      existing.publisherInputs.definitionName !== definition.name ||
      existing.publisherInputs.buildStatus)
  ) {
    throw new Error(
      "An existing Refracto hook has different filters or is disabled. Check Project settings → Service hooks."
    )
  }

  if (!existing) {
    changes.push({
      name: "Build completed service hook",
      path: hooks,
      body: {
        publisherId: "tfs",
        eventType: "build.complete",
        resourceVersion: "2.0",
        publisherInputs: { projectId: project.id, definitionName: definition.name },
        consumerId: "webHooks",
        consumerActionId: "httpRequest",
        consumerInputs: {
          url,
          basicAuthUsername: "refracto",
          basicAuthPassword: hookSecret,
          messagesToSend: "none",
          detailedMessagesToSend: "none",
          resourceDetailsToSend: "all"
        }
      }
    })
  }

  function policy(type, name, settings, match) {
    const found = branch.value.find(
      (p) =>
        !p.isDeleted &&
        p.type.id === type &&
        match(p.settings) &&
        p.settings.scope?.some(
          (s) => s.repositoryId === repository && s.refName === refName && s.matchKind.toLowerCase() === "exact"
        )
    )

    if (found) {
      if (!found.isBlocking || !found.isEnabled || Object.entries(settings).some(([k, v]) => found.settings[k] !== v)) {
        throw new Error("Review the existing " + name + " policy. Refracto will not overwrite it.")
      }

      return
    }

    changes.push({
      name,
      path: policies,
      body: { isEnabled: true, isBlocking: true, type: { id: type }, settings: { ...settings, scope } }
    })
  }

  policy(
    BUILD,
    "Refracto capture",
    {
      buildDefinitionId: pipeline,
      displayName: "Refracto capture",
      manualQueueOnly: false,
      queueOnSourceUpdateOnly: false,
      validDuration: 0
    },
    (s) => s.buildDefinitionId === pipeline
  )
  policy(
    STATUS,
    "Refracto screenshots",
    {
      statusName: "review",
      statusGenre: "Refracto",
      authorId: publisherId,
      invalidateOnSourceUpdate: true,
      defaultDisplayName: "Refracto screenshots",
      policyApplicability: 0
    },
    (s) => s.statusGenre === "Refracto" && s.statusName === "review"
  )

  return { repository: definition.repository.name, pipeline: definition.name, targetBranch, url, publisherId, changes }
}

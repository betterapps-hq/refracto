import { makeStyles, Tab, TabList } from "@fluentui/react-components"
import { useState } from "react"
import type { NewProjectOptions } from "../../../../../review/model.ts"
import { useNewProjectChoice } from "../useNewProjectChoice.ts"
import { AddAccount } from "./AddAccount.tsx"
import { AskAdmin } from "./AskAdmin.tsx"
import { AzureProject } from "./AzureProject.tsx"
import { ConnectCode } from "./ConnectCode.tsx"
import { NewProjectSteps } from "./NewProjectSteps.tsx"
import { WaitingForOwner } from "./WaitingForOwner.tsx"

const useStyles = makeStyles({ tabs: { paddingInline: "clamp(4px, 3vw, 20px)" } })

export interface NewProjectStartProps {
  options: NewProjectOptions
}

/** Shows what is missing before someone can choose a repository, one thing at a time. */
export function NewProjectStart({ options }: NewProjectStartProps) {
  const classes = useStyles()
  const [provider, setProvider] = useState("github")
  const allowed = options.organizations.filter((org) => org.canConnectAzure)

  if (!allowed.length) {
    return <GitHubProject options={options} />
  }

  return (
    <>
      <TabList
        className={classes.tabs}
        aria-label="Repository provider"
        selectedValue={provider}
        onTabSelect={(_, data) => setProvider(String(data.value))}
      >
        <Tab value="github">GitHub</Tab>
        <Tab value="azure">Azure DevOps</Tab>
      </TabList>
      {provider === "azure" ? <AzureProject organizations={allowed} /> : <GitHubProject options={options} />}
    </>
  )
}

function GitHubProject({ options }: NewProjectStartProps) {
  const { organizations, isConnected, accounts, addAccountUrl } = options
  const { accountId, chooseAccount } = useNewProjectChoice()
  const ownOrganizations = organizations.filter(({ canCreate }) => canCreate)
  const ready = accounts.find(({ isWaiting }) => !isWaiting)
  const account = accounts.find(({ id }) => id === accountId) ?? ready ?? accounts[0]

  if (ownOrganizations.length === 0) {
    return <AskAdmin organization={organizations[0]?.name ?? null} />
  }

  if (!isConnected) {
    return <ConnectCode />
  }

  if (!account) {
    return <AddAccount url={addAccountUrl} />
  }

  if (account.isWaiting) {
    return (
      <WaitingForOwner
        account={account.name}
        addAccountUrl={addAccountUrl}
        onUseOther={ready ? () => chooseAccount(ready.id) : null}
      />
    )
  }

  return <NewProjectSteps account={account} accounts={accounts} organizations={ownOrganizations} />
}

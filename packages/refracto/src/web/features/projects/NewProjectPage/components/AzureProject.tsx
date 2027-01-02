import { Button, Field, Input, Link, makeStyles, Select, Subtitle2, Text, tokens } from "@fluentui/react-components"
import { useState, type FormEvent } from "react"
import { z } from "zod"
import type { ProjectOrganization } from "../../../../../review/model.ts"
import { STEP_EDGE } from "./NewProjectSteps.styles.ts"

const useStyles = makeStyles({
  panel: {
    display: "grid",
    gridTemplateColumns: "minmax(0,1fr)",
    maxWidth: "700px",
    gap: tokens.spacingVerticalL,
    padding: "24px " + STEP_EDGE + " 48px",
    overflowY: "auto",
    alignContent: "start",
    overflowWrap: "anywhere",
    "& h2": { margin: 0 }
  },
  fields: {
    alignItems: "start",
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,240px),1fr))",
    gap: tokens.spacingHorizontalM
  },
  actions: { display: "flex", gap: tokens.spacingHorizontalS, alignItems: "center" },
  value: { flexGrow: 1, minWidth: 0 },
  error: { color: tokens.colorPaletteRedForeground1 }
})

const response = z.object({ projectId: z.string(), settings: z.string(), capture: z.string() })

function Secret({ label, value }: { label: string; value: string }) {
  const classes = useStyles()
  const [copied, setCopied] = useState(false)

  return (
    <div className={classes.actions}>
      <Input
        className={classes.value}
        aria-label={label}
        readOnly
        type="password"
        value={value}
        onFocus={(event) => event.target.select()}
      />
      <Button
        onClick={async () => {
          await navigator.clipboard.writeText(value)
          setCopied(true)
        }}
      >
        {copied ? "Copied" : "Copy " + label}
      </Button>
    </div>
  )
}

export function AzureProject({ organizations }: { organizations: readonly ProjectOrganization[] }) {
  const classes = useStyles()
  const [created, setCreated] = useState<z.infer<typeof response>>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")

  async function connect(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    setBusy(true)
    setError("")

    try {
      const result = await fetch("/api/azure-devops/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        redirect: "error",
        body: JSON.stringify({ ...Object.fromEntries(form), pipeline: Number(form.get("pipeline")) })
      })

      const body: unknown = await result.json()

      if (!result.ok) {
        setError(
          z.object({ message: z.string() }).safeParse(body).data?.message ??
            "Check the publisher permissions and pipeline ID."
        )

        return
      }

      setCreated(response.parse(body))
    } catch {
      setError("Refracto couldn’t connect to Azure DevOps. Check your connection and try again.")
    } finally {
      setBusy(false)
    }
  }

  if (created) {
    return (
      <section className={classes.panel} aria-label="Azure DevOps setup">
        <Subtitle2 as="h2">Connect the validation pipeline</Subtitle2>
        <Text>Save these private settings now. Refracto shows them only once.</Text>
        <Text>
          Run this command in your Storybook folder, then commit the generated files. Point the pipeline at
          azure-pipelines-refracto.yml.
        </Text>
        <code>npx @better-apps/refracto-cli init --yes --project-id {created.projectId}</code>
        {created.capture && (
          <>
            <Text>
              Save the capture connection as a secret pipeline variable named REFRACTO_AZURE_CAPTURE. Only trusted
              pipelines should use this project’s worker capacity.
            </Text>
            <Secret label="capture connection" value={created.capture} />
          </>
        )}
        <Text>
          Install{" "}
          <Link
            href="https://marketplace.visualstudio.com/items?itemName=BetterApps.refracto"
            target="_blank"
            rel="noopener noreferrer"
          >
            Refracto Visual Testing
          </Link>
          . Open Project settings → Refracto in Azure DevOps and paste the connection settings to review the hook and
          merge policies.
        </Text>
        <Secret label="connection settings" value={created.settings} />
        <Link href={"/projects/" + created.projectId + "/runs"}>Open project</Link>
      </section>
    )
  }

  return (
    <form className={classes.panel} onSubmit={connect}>
      <Subtitle2 as="h2">Connect Azure Repos</Subtitle2>
      <Text>
        Choose a validation pipeline for your Storybook. If you don’t have one, save a starter YAML pipeline in Azure
        Pipelines. You can replace its YAML after setup.
      </Text>
      <Field label="Refracto organization">
        <Select name="organizationId">
          {organizations.map((org) => (
            <option key={org.id} value={org.id}>
              {org.name}
            </option>
          ))}
        </Select>
      </Field>
      <div className={classes.fields}>
        <Field required label="Azure organization">
          <Input required name="organization" placeholder="contoso" />
        </Field>
        <Field required label="Azure project">
          <Input required name="project" placeholder="Store" />
        </Field>
        <Field required label="Pipeline ID" hint="Find definitionId in the pipeline URL.">
          <Input required type="number" min={1} name="pipeline" />
        </Field>
        <Field label="Storybook project folder">
          <Input name="folder" placeholder="Leave empty for the repository root" />
        </Field>
      </div>
      <Text>Refracto’s managed cloud processes screenshots on its worker farm.</Text>
      <Field
        label="Publisher access token"
        required
        hint="Use a dedicated Azure account with Build (Read), Code (Read &amp; write) and Pull Request Threads (Read &amp; write) permissions. Refracto encrypts this token and keeps it out of your pipeline."
      >
        <Input type="password" required name="token" autoComplete="off" />
      </Field>
      {error && (
        <Text role="alert" className={classes.error}>
          {error}
        </Text>
      )}
      <div className={classes.actions}>
        <Button type="submit" appearance="primary" disabled={busy}>
          {busy ? "Connecting…" : "Connect pipeline"}
        </Button>
      </div>
    </form>
  )
}

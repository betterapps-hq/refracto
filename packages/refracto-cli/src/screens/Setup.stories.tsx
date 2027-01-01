import type { Meta, StoryObj } from "@storybook/react-vite"
import { initPrompts } from "../fixtures/initPrompts.ts"
import { fullTerminal, otherTerminals } from "../fixtures/terminals.ts"
import type { Terminal as TerminalType } from "../terminal/terminal.ts"
import { drawSetup, type SetupPart, type SetupView } from "./drawSetup.ts"
import { Terminal } from "./Terminal.tsx"

interface SetupProps extends Partial<SetupView> {
  terminal: TerminalType
}

const packages: SetupPart = {
  label: "Packages",
  values: ["@better-apps/refracto-cli"],
  state: "planned"
}

const settings: SetupPart = { label: "Settings", values: ["apps/web/refracto.config.ts"], state: "planned" }
const workflow: SetupPart = { label: "Workflow", values: [".github/workflows/refracto.yml"], state: "planned" }

const view: SetupView = {
  name: "apps/web",
  step: "ask",
  parts: [
    packages,
    settings,
    workflow,
    { label: "Publisher", values: [".github/workflows/refracto-publish.yml"], state: "planned" }
  ],
  capture: "Refracto’s managed cloud will take and compare screenshots for https://app.refracto.dev/projects/shop123.",
  note: null,
  next: [
    { command: "cd apps/web", reason: "Go to the project" },
    { command: "npx refracto", reason: "Publish Storybook" }
  ],
  tick: 2
}

const done: Partial<SetupView> = {
  step: "done",
  parts: view.parts.map((part) => ({ ...part, state: "added" }))
}

/** Shows what `refracto init` adds to a repository. */
function Setup({ terminal, ...changes }: SetupProps) {
  const setup = { ...view, ...changes }
  const lines = drawSetup(setup, terminal)

  if (setup.step === "ask") {
    lines.push(initPrompts.confirm.trimEnd())
  }

  return <Terminal text={lines.join("\n")} terminal={terminal} />
}

const meta = {
  title: "Screens/Setup",
  component: Setup,
  args: { terminal: { ...fullTerminal, rows: 20 } }
} satisfies Meta<typeof Setup>

export default meta

type Story = StoryObj<typeof meta>

export const Default: Story = {}

export const Adding: Story = {
  args: { step: "adding", parts: [{ ...packages, state: "adding" }, settings, workflow] }
}

export const Done: Story = { args: done }

export const SomeThere: Story = {
  args: {
    parts: [packages, settings, { ...workflow, state: "there" }],
    capture: "GitHub Actions will take and compare screenshots for https://review.example.com/projects/shop123."
  }
}

export const EverythingThere: Story = {
  args: { step: "done", parts: view.parts.map((part) => ({ ...part, state: "there" })) }
}

export const Light: Story = { args: { ...done, terminal: { ...otherTerminals.light, rows: 14 } } }

export const OnlyLetters: Story = { args: { ...done, terminal: { ...otherTerminals.onlyLetters, rows: 14 } } }

export const NarrowWindow: Story = { args: { terminal: { ...otherTerminals.narrow, rows: 22 } } }

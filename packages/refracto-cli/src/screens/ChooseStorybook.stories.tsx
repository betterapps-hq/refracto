import type { Meta, StoryObj } from "@storybook/react-vite"
import { initPrompts } from "../fixtures/initPrompts.ts"
import { fullTerminal, otherTerminals } from "../fixtures/terminals.ts"
import { Terminal } from "./Terminal.tsx"

const narrow = { ...otherTerminals.narrow, rows: 14 }

const meta = {
  title: "Screens/ChooseStorybook",
  component: Terminal,
  args: { text: initPrompts.choose, terminal: { ...fullTerminal, rows: 14 } }
} satisfies Meta<typeof Terminal>

export default meta

type Story = StoryObj<typeof meta>

export const Default: Story = {}

export const Many: Story = { args: { text: initPrompts.many, terminal: { ...fullTerminal, rows: 20 } } }

export const OnlyLetters: Story = {
  name: "No color",
  args: { text: initPrompts.plain, terminal: { ...otherTerminals.noColor, rows: 14 } }
}

export const NarrowWindow: Story = { args: { text: initPrompts.narrow, terminal: narrow } }

export const Capture: Story = { args: { text: initPrompts.capture } }

export const CaptureNarrow: Story = { args: { text: initPrompts.captureNarrow, terminal: narrow } }

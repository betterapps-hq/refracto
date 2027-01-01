import type { Meta, StoryObj } from "@storybook/react-vite"
import { failsToAnswer, neverAnswers } from "../../../../../testing/sources.ts"
import { withSpace } from "../../../../../testing/withSpace.tsx"
import { StorybookSection } from "./StorybookSection.tsx"
import { publishedStorybook, withActiveToken } from "./storybookSettings.ts"

const meta = {
  title: "Settings/StorybookSection",
  component: StorybookSection,
  args: { name: "Contoso design system", storybook: publishedStorybook },
  decorators: [withSpace({ maxWidth: 1070, containerType: "inline-size" })]
} satisfies Meta<typeof StorybookSection>

export default meta

type Story = StoryObj<typeof meta>

export const Published: Story = {}
export const ActiveToken: Story = { parameters: { source: withActiveToken } }
export const BeforeFirstUpload: Story = { args: { storybook: { state: "missing" } } }
export const Viewer: Story = { parameters: { source: () => ({ loadUploadTokenStatus: async () => null }) } }
export const CheckingToken: Story = { parameters: { source: () => ({ loadUploadTokenStatus: neverAnswers }) } }
export const TokenUnavailable: Story = { parameters: { source: () => ({ loadUploadTokenStatus: failsToAnswer }) } }

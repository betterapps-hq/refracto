import type { ReviewSource } from "../../../../../../review/source.ts"
import { projectAddress, storybookAddress } from "../../../../../../reviewAddress.ts"

const id = "shop123"

export const publishedStorybook = {
  state: "ready",
  url: storybookAddress(projectAddress(id), "production").slice(0, -1)
} as const

/** Start each preview with its own token, so revoking it only affects this story. */
export function withActiveToken(demo: ReviewSource): Partial<ReviewSource> {
  const ready = demo.changeUploadToken(false)

  return {
    async loadUploadTokenStatus() {
      await ready

      return demo.loadUploadTokenStatus()
    }
  }
}

export const storybookSettings = (active: boolean) => ({
  url: "/settings?tab=project",
  inFrame: true,
  source: (demo: ReviewSource): Partial<ReviewSource> => ({
    ...(active && withActiveToken(demo)),
    loadProjectDetails: async () => ({ ...(await demo.loadProjectDetails()), id }),
    loadProject: async () => ({ ...(await demo.loadProject()), id, storybook: publishedStorybook }),
    listOrganizationPeople: async () => ({ ...(await demo.listOrganizationPeople()), canChange: false })
  })
})

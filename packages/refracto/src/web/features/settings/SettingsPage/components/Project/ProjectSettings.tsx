import { PhoneDesktop28Regular } from "@fluentui/react-icons"
import { useGetProjectQuery } from "../../../../../shared/api/reviewApi.ts"
import { SettingsProblem } from "../SettingsProblem.tsx"
import { SettingsSkeleton } from "../SettingsSkeleton.tsx"
import { ChecksSection } from "./ChecksSection.tsx"
import { DeleteSection } from "./DeleteSection.tsx"
import { DetailsSection } from "./DetailsSection.tsx"
import { ModeSection } from "./ModeSection.tsx"
import { StorybookSection } from "./StorybookSection.tsx"

/** What every run of the project captures and checks. */
export function ProjectSettings() {
  const { data: project, error, isFetching, refetch } = useGetProjectQuery()

  if (!project) {
    return error ? (
      <SettingsProblem icon={<PhoneDesktop28Regular />} error={error} isRetrying={isFetching} onRetry={refetch} />
    ) : (
      <SettingsSkeleton cardCount={5} />
    )
  }

  return (
    <>
      <DetailsSection project={project} />
      <StorybookSection name={project.name} storybook={project.storybook} />
      <ModeSection modes={project.modes} configFile={project.configFile} />
      <ChecksSection />
      <DeleteSection />
    </>
  )
}

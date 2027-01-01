import { Button, makeStyles, tokens } from "@fluentui/react-components"
import { useDisclosure, useMediaQuery } from "@mantine/hooks"
import type { Project } from "../../../../../../review/model.ts"
import { useGetProjectDetailsQuery, useUpdateProjectMutation } from "../../../../../shared/api/reviewApi.ts"
import { FolderDialog } from "../../../../../shared/components/FolderDialog/FolderDialog.tsx"
import { RenameDialog } from "../../../../../shared/components/RenameDialog/RenameDialog.tsx"
import { Section } from "../../../../../shared/components/Section/Section.tsx"
import { describeFolder } from "../../../../../shared/folders.ts"
import { useSave } from "../../../../../shared/hooks/useSave.ts"
import { PHONE, PHONE_QUERY } from "../../../../../shared/media.ts"
import { SettingRow } from "../SettingRow.tsx"
import { SettingRows } from "../SettingRows.tsx"
import { describeAudience } from "./audience.ts"
import { AudienceChoice } from "./AudienceChoice.tsx"
import { Guests } from "./Guests.tsx"
import { ProjectIdRow } from "./ProjectIdRow.tsx"

const useStyles = makeStyles({
  edit: { [PHONE]: { minWidth: "auto", paddingInline: "0", color: tokens.colorBrandForegroundLink } }
})

type DetailsSectionProps = { project: Pick<Project, "id" | "name"> }

/** The project’s name, public ID, location and audience. */
export function DetailsSection({ project }: DetailsSectionProps) {
  const classes = useStyles()
  const isPhone = useMediaQuery(PHONE_QUERY, false, { getInitialValueInEffect: false })
  const save = useSave()
  const [isRenaming, renaming] = useDisclosure()
  const [updateProject, { isLoading }] = useUpdateProjectMutation()
  const { data: details } = useGetProjectDetailsQuery()

  if (!details && !project.id) {
    return null
  }

  const { name, id } = details ?? project

  const action = { className: classes.edit, appearance: isPhone ? "transparent" : "secondary" } as const

  const change = (next: Parameters<typeof updateProject>[0]) =>
    void save("The change wasn’t saved", () => updateProject(next).unwrap())

  return (
    <Section title="General">
      <SettingRows>
        <SettingRow title="Name" note={name}>
          {details?.canChange && (
            <Button {...action} aria-label="Rename the project" onClick={renaming.open}>
              Rename
            </Button>
          )}
        </SettingRow>
        {id && <ProjectIdRow id={id} />}
        {details && (
          <>
            <SettingRow title="Folder" note={describeFolder(details.folder)}>
              {details.canChange && (
                <FolderDialog repository={details.repository} onChoose={(chosen) => change({ folder: chosen })}>
                  <Button {...action} aria-label="Change the folder">
                    Change
                  </Button>
                </FolderDialog>
              )}
            </SettingRow>
            <SettingRow title="Who can open it" {...(isPhone && { note: describeAudience(details) })}>
              {(!isPhone || details.canChange) && (
                <AudienceChoice compact={isPhone} details={details} onChange={change} />
              )}
            </SettingRow>
          </>
        )}
      </SettingRows>
      {details && <Guests project={details} />}
      {isRenaming && (
        <RenameDialog
          title="Rename the project"
          name={name}
          isSaving={isLoading}
          onRename={(next) => updateProject({ name: next }).unwrap()}
          onClose={renaming.close}
        />
      )}
    </Section>
  )
}

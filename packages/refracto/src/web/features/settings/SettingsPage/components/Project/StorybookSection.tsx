import { Body1Strong, Link, mergeClasses } from "@fluentui/react-components"
import { Copy20Regular, Open16Regular } from "@fluentui/react-icons"
import { useMediaQuery } from "@mantine/hooks"
import { Fragment } from "react"
import type { Project } from "../../../../../../review/model.ts"
import { CopyButton } from "../../../../../shared/components/CopyButton/CopyButton.tsx"
import { Quiet } from "../../../../../shared/components/Quiet/Quiet.tsx"
import { Section } from "../../../../../shared/components/Section/Section.tsx"
import { StorybookLogo } from "../../../../../shared/components/StorybookLogo/StorybookLogo.tsx"
import { PHONE_QUERY } from "../../../../../shared/media.ts"
import { SettingRows } from "../SettingRows.tsx"
import { useStorybookSectionStyles } from "./StorybookSection.styles.ts"
import { UploadTokenRow } from "./UploadTokenRow.tsx"

type StorybookSectionProps = Pick<Project, "name" | "storybook">

export function StorybookSection({ name, storybook }: StorybookSectionProps) {
  const classes = useStorybookSectionStyles()
  const isPhone = useMediaQuery(PHONE_QUERY, false, { getInitialValueInEffect: false })
  const url = storybook.state === "ready" ? new URL(`${storybook.url}/`, location.origin).href : null

  return (
    <Section title="Storybook">
      <SettingRows>
        <div className={classes.row}>
          <span className={mergeClasses(classes.icon, classes.book)}>
            <StorybookLogo size={24} />
          </span>
          {url ? (
            <>
              <div className={classes.words}>
                <Link className={classes.link} href={url} target="_blank" rel="noreferrer">
                  {name} <Open16Regular aria-hidden />
                </Link>
                <Quiet isSmall={isPhone}>
                  {url
                    .replace(/^https?:\/\//, "")
                    .split("/")
                    .slice(0, -1)
                    .map((part, index) => (
                      <Fragment key={index}>
                        {part}/<wbr />
                      </Fragment>
                    ))}
                </Quiet>
              </div>
              <CopyButton
                label="Copy link"
                text={url}
                icon={<Copy20Regular />}
                iconOnly={isPhone}
                className={classes.copy}
              />
            </>
          ) : (
            <div className={classes.words}>
              <Body1Strong>{name}</Body1Strong>
              <Quiet>
                {storybook.state === "uploading" ? (
                  "Uploading Storybook…"
                ) : (
                  <>
                    Run <code>npx refracto</code> to publish your Storybook.
                  </>
                )}
              </Quiet>
            </div>
          )}
        </div>
        <UploadTokenRow />
      </SettingRows>
    </Section>
  )
}

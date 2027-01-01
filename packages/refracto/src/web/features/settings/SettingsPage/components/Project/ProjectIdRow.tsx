import { Body1Strong, Button, makeStyles, tokens } from "@fluentui/react-components"
import { Checkmark16Regular, Copy16Regular } from "@fluentui/react-icons"
import { useClipboard } from "@mantine/hooks"
import { PHONE } from "../../../../../shared/media.ts"

const useStyles = makeStyles({
  row: {
    display: "flex",
    alignItems: "center",
    flexWrap: "wrap",
    gap: "14px",
    padding: "12px 0",
    minHeight: "56px",
    boxSizing: "border-box",
    [PHONE]: { justifyContent: "space-between" }
  },
  id: {
    backgroundColor: tokens.colorNeutralBackground3,
    fontFamily: tokens.fontFamilyMonospace,
    fontWeight: tokens.fontWeightRegular,
    userSelect: "text",
    fontSize: "13px",
    minHeight: "28px",
    overflowWrap: "anywhere"
  }
})

type ProjectIdRowProps = { id: string }

export function ProjectIdRow({ id }: ProjectIdRowProps) {
  const classes = useStyles()
  const clipboard = useClipboard()

  return (
    <div className={classes.row}>
      <Body1Strong>Project ID</Body1Strong>
      <Button
        size="small"
        appearance="subtle"
        aria-label={`Copy project ID ${id}`}
        className={classes.id}
        iconPosition="after"
        icon={clipboard.copied ? <Checkmark16Regular /> : <Copy16Regular />}
        onClick={() => clipboard.copy(id)}
      >
        {id}
      </Button>
      {clipboard.error && <span role="alert">Select the ID and copy it manually.</span>}
    </div>
  )
}

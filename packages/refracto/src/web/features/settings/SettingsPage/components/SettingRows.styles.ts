import { makeStyles, tokens } from "@fluentui/react-components"
import { PHONE } from "../../../../shared/media.ts"

export const useSettingRowsStyles = makeStyles({
  card: { gap: "0", padding: "4px 20px", borderRadius: tokens.borderRadiusXLarge, [PHONE]: { padding: "0 16px" } },
  rows: { "& > * + *": { borderTop: `1px solid ${tokens.colorNeutralStroke2}` } }
})

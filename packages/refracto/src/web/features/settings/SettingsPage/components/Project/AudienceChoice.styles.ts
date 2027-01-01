import { makeStyles, tokens } from "@fluentui/react-components"

export const useAudienceChoiceStyles = makeStyles({
  // Leaves room for the names of two teams.
  dropdown: { width: "280px", maxWidth: "100%", minWidth: "0" },
  compact: { minWidth: "0", borderBottomStyle: "none" },
  change: { paddingInline: "0", color: tokens.colorBrandForegroundLink, fontWeight: tokens.fontWeightSemibold },
  divider: { flex: "none", margin: "4px 0" }
})

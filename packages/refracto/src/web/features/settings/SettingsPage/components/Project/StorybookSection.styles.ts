import { makeStyles, tokens } from "@fluentui/react-components"
import { PHONE, TIGHT } from "../../../../../shared/media.ts"

export const useStorybookSectionStyles = makeStyles({
  row: {
    display: "grid",
    gridTemplateColumns: "40px minmax(0, 1fr) auto",
    alignItems: "center",
    gap: "12px 16px",
    padding: "20px 2px",
    minHeight: "86px",
    boxSizing: "border-box",
    [PHONE]: { gap: "12px", padding: "14px 0" }
  },
  icon: {
    display: "grid",
    placeItems: "center",
    width: "40px",
    height: "40px",
    borderRadius: tokens.borderRadiusXLarge,
    backgroundColor: tokens.colorNeutralBackground3,
    color: tokens.colorNeutralForeground2
  },
  book: { backgroundColor: `color-mix(in srgb, #ff4785 9%, ${tokens.colorNeutralBackground1})` },
  words: { display: "grid", justifyItems: "start", gap: "4px", overflowWrap: "anywhere" },
  link: {
    fontWeight: tokens.fontWeightSemibold,
    fontSize: "15px",
    maxWidth: "100%",
    "& svg": { verticalAlign: "middle", marginLeft: "2px" },
    [PHONE]: { fontSize: tokens.fontSizeBase300 }
  },
  copy: { [PHONE]: { width: "40px", height: "40px" } },
  tokenRow: {
    [TIGHT]: { gridTemplateColumns: "40px minmax(0,1fr)", alignItems: "start" }
  },
  heading: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: "4px 10px" },
  badge: {
    backgroundColor: tokens.colorStatusSuccessBackground1,
    color: tokens.colorStatusSuccessForeground1,
    display: "inline-flex",
    alignItems: "center",
    gap: "6px",
    padding: "1px 8px",
    borderRadius: tokens.borderRadiusCircular,
    "::before": {
      content: '""',
      width: "6px",
      height: "6px",
      backgroundColor: "currentColor",
      borderRadius: tokens.borderRadiusCircular
    }
  },
  action: { justifySelf: "start", [TIGHT]: { gridColumn: "2" } },
  revoke: { color: tokens.colorStatusDangerForeground1 },
  surface: {
    width: "min(510px, calc(100vw - 32px))",
    overflowWrap: "anywhere",
    "& button": { minWidth: "64px" },
    "& .fui-DialogActions": { marginTop: "8px" }
  },
  token: {
    display: "block",
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase300,
    overflowWrap: "anywhere",
    userSelect: "all",
    marginTop: "16px",
    padding: "14px",
    backgroundColor: tokens.colorNeutralBackground2,
    border: `1px solid ${tokens.colorNeutralStroke2}`,
    borderRadius: tokens.borderRadiusMedium
  },
  confirm: {
    backgroundColor: tokens.colorStatusDangerBackground3,
    color: tokens.colorNeutralForegroundOnBrand,
    ":hover": { backgroundColor: tokens.colorPaletteRedForeground1 },
    ":active": { backgroundColor: tokens.colorPaletteRedForeground2 }
  }
})

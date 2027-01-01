import {
  Button,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle
} from "@fluentui/react-components"
import { CopyButton } from "../../../../../shared/components/CopyButton/CopyButton.tsx"
import { useStorybookSectionStyles } from "./StorybookSection.styles.ts"

type UploadTokenDialogProps = {
  onClose: () => void
} & ({ token: string } | { onRevoke: () => void })

export function UploadTokenDialog(props: UploadTokenDialogProps) {
  const classes = useStorybookSectionStyles()
  const isCopying = "token" in props

  return (
    <Dialog open onOpenChange={props.onClose}>
      <DialogSurface className={classes.surface}>
        <DialogBody>
          <DialogTitle>{isCopying ? "Copy your upload token" : "Revoke this upload token?"}</DialogTitle>
          <DialogContent>
            {isCopying ? (
              <>
                Save this token as REFRACTO_PROJECT_TOKEN in your CI secret store. You won’t be able to see it again.
                <code className={classes.token}>{props.token}</code>
              </>
            ) : (
              "Uploads using this token will stop working immediately. Your published Storybook will stay online."
            )}
          </DialogContent>
          <DialogActions>
            <Button onClick={props.onClose}>{isCopying ? "Done" : "Cancel"}</Button>
            {isCopying ? (
              <CopyButton label="Copy token" appearance="primary" text={props.token} />
            ) : (
              <Button appearance="primary" className={classes.confirm} onClick={props.onRevoke}>
                Revoke token
              </Button>
            )}
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  )
}

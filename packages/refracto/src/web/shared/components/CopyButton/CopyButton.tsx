import { Button, type ButtonProps } from "@fluentui/react-components"
import { Checkmark20Regular } from "@fluentui/react-icons"
import { useClipboard } from "@mantine/hooks"

export interface CopyButtonProps extends Pick<ButtonProps, "appearance" | "className" | "icon"> {
  iconOnly?: boolean
  label: string
  text: string
}

const CONFIRMS_FOR_MS = 2000

/** Copies a text, and says so for a moment. */
export function CopyButton({ label, text, iconOnly, ...look }: CopyButtonProps) {
  const clipboard = useClipboard({ timeout: CONFIRMS_FOR_MS })

  const message = clipboard.copied ? "Copied" : label

  return (
    <>
      <Button
        {...look}
        aria-label={iconOnly ? message : undefined}
        icon={iconOnly && clipboard.copied ? <Checkmark20Regular /> : look.icon}
        onClick={() => clipboard.copy(text)}
      >
        {iconOnly ? undefined : message}
      </Button>
      {clipboard.error && <span role="alert">Couldn’t copy to the clipboard.</span>}
    </>
  )
}

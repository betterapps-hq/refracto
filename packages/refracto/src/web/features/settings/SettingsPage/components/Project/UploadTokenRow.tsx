import {
  Body1Strong,
  Button,
  Caption1Strong,
  mergeClasses,
  Skeleton,
  SkeletonItem,
  useRestoreFocusTarget
} from "@fluentui/react-components"
import { Add20Regular, Key24Regular } from "@fluentui/react-icons"
import { useState } from "react"
import { useDispatch } from "react-redux"
import { z } from "zod"
import { reviewApi, useGetUploadTokenStatusQuery } from "../../../../../shared/api/reviewApi.ts"
import { LoadError } from "../../../../../shared/components/LoadError/LoadError.tsx"
import { Quiet } from "../../../../../shared/components/Quiet/Quiet.tsx"
import { useAttempt } from "../../../../../shared/hooks/useAttempt.ts"
import { useNotify } from "../../../../../shared/hooks/useNotify.tsx"
import { projectAddress } from "../../../../../shared/projectAddress.ts"
import { useStorybookSectionStyles } from "./StorybookSection.styles.ts"
import { UploadTokenDialog } from "./UploadTokenDialog.tsx"

// Keep the one-time value out of Redux actions and the query cache.
async function changeToken(method: "POST" | "DELETE") {
  const response = await fetch(`/api${projectAddress}/upload-token`, {
    method,
    headers: { "content-type": "application/json" },
    cache: "no-store"
  })

  const data: unknown = await response.json()

  if (!response.ok) {
    throw Object.assign(new Error(response.statusText), { status: response.status, data })
  }

  return method === "POST" ? z.object({ token: z.string().min(1) }).parse(data).token : null
}

export function UploadTokenRow() {
  const classes = useStorybookSectionStyles()
  const restoresFocus = useRestoreFocusTarget()
  const dispatch = useDispatch()
  const attempt = useAttempt()
  const notify = useNotify()
  const { data, isFetching, error, refetch } = useGetUploadTokenStatusQuery()
  const [isSaving, setSaving] = useState(false)
  const [dialog, setDialog] = useState<{ token: string } | "revoke" | null>(null)

  async function save(method: "POST" | "DELETE") {
    setSaving(true)
    await attempt(async () => {
      const token = await changeToken(method)

      if (token) {
        setDialog({ token })
      } else {
        notify({ title: "Upload token revoked" })
      }
    })

    // Another reviewer or the CLI may have changed the token, even after a conflict.
    dispatch(reviewApi.util.invalidateTags(["UploadToken"]))
    setSaving(false)
  }

  if (data === null) {
    return null
  }

  const close = () => setDialog(null)

  return (
    <>
      {error !== undefined && (
        <LoadError isSmall subject="The upload token status" error={error} isRetrying={isFetching} onRetry={refetch} />
      )}
      {error === undefined && data && (
        <div className={mergeClasses(classes.row, classes.tokenRow)}>
          <span className={classes.icon}>
            <Key24Regular aria-hidden />
          </span>
          <div className={classes.words}>
            <div className={classes.heading}>
              <Body1Strong>Upload token</Body1Strong>
              {data.active && <Caption1Strong className={classes.badge}>Active</Caption1Strong>}
            </div>
            <Quiet>
              {data.active
                ? "Anyone with this token can replace your Storybook."
                : "For automated uploads outside GitHub Actions. You can also sign in with the CLI."}
            </Quiet>
          </div>
          <Button
            {...restoresFocus}
            className={mergeClasses(classes.action, data.active && classes.revoke)}
            disabledFocusable={isSaving || isFetching}
            icon={data.active ? undefined : <Add20Regular />}
            onClick={() => (data.active ? setDialog("revoke") : void save("POST"))}
          >
            {data.active ? "Revoke token" : "Create token"}
          </Button>
        </div>
      )}
      {error === undefined && !data && (
        <Skeleton aria-label="Checking upload token" className={classes.row}>
          <SkeletonItem size={40} />
          <SkeletonItem size={16} />
        </Skeleton>
      )}
      {dialog === "revoke" ? (
        <UploadTokenDialog
          onClose={close}
          onRevoke={() => {
            close()
            void save("DELETE")
          }}
        />
      ) : (
        dialog && <UploadTokenDialog token={dialog.token} onClose={close} />
      )}
    </>
  )
}

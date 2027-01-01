import { Button, Skeleton, SkeletonItem, Spinner } from "@fluentui/react-components"
import { useTimeout } from "@mantine/hooks"
import { parseAsStringLiteral, useQueryState } from "nuqs"
import { useEffect, useEffectEvent, useRef, useState, type ReactNode } from "react"
import { TERMINAL_PAGE, type WaitingTerminal } from "../../../../../review/terminalSignIn.ts"
import { describeError } from "../../../../shared/api/describeError.ts"
import {
  useAnswerTerminalMutation,
  useGetAccountQuery,
  useGetSignInWaysQuery,
  type Account
} from "../../../../shared/api/signInApi.ts"
import { InlineMessage } from "../../../../shared/components/InlineMessage/InlineMessage.tsx"
import { CurrentAccount } from "../../components/CurrentAccount.tsx"
import { FirstScene } from "../../components/FirstScene.tsx"
import { NotWorking } from "../../components/NotWorking.tsx"
import { SignInLayout } from "../../components/SignInLayout.tsx"
import { SignInWays } from "../../components/SignInWays.tsx"
import { SIGN_IN_PROBLEMS } from "../../signInProblems.ts"
import { keepCode, readKeptCode } from "../keptCode.ts"
import { useTerminalPageStyles } from "../TerminalPage.styles.ts"
import { findProblem } from "../terminalProblem.ts"
import { ConnectButton } from "./ConnectButton.tsx"
import { TerminalCard } from "./TerminalCard.tsx"
import type { TerminalEnd } from "./TerminalEnded.tsx"

export interface ConfirmTerminalProps {
  code: string
  terminal: WaitingTerminal
  /** When the code stops working. */
  endsAt: number
  /** GitHub led back here without connecting. */
  hasFailed: boolean
  onEnd: (answer: TerminalAnswer) => void
}

/** What comes after the question. */
export type TerminalAnswer =
  | { name: "ended"; end: TerminalEnd; isConnection: boolean }
  | { name: "notAnswering" }
  | { name: "signedIn" }

const WORDS = {
  signIn: { title: "Sign in to your terminal?", failed: "Your terminal didn’t get your answer. Try again." },
  connect: { title: "Connect GitHub to your terminal?", failed: "GitHub didn’t connect. Try again." }
}

const OTHER_PERSON = "Your terminal is signed in as someone else. Use the same account here."

/** Asks whether this is really someone's own terminal. Nothing happens without their click. */
export function ConfirmTerminal({ code, terminal, endsAt, hasFailed, onEnd }: ConfirmTerminalProps) {
  const isConnection = terminal.connects !== null
  const words = isConnection ? WORDS.connect : WORDS.signIn
  const { data: account, error: accountError, refetch: findAccount } = useGetAccountQuery()
  const isSignedOut = describeError(accountError).status === 401
  const { data: ways, error: waysError, refetch: findWays } = useGetSignInWaysQuery(undefined, { skip: !isSignedOut })
  const [problem] = useQueryState("problem", parseAsStringLiteral(["interrupted", "no-account"]))
  const [answer, { isLoading, originalArgs }] = useAnswerTerminalMutation()
  const [message, setMessage] = useState(hasFailed ? words.failed : null)
  const [isLeaving, setIsLeaving] = useState(false)
  const [lifeMs] = useState(() => endsAt - Date.now())
  const [returnId] = useQueryState("terminalSignIn")
  const [nextId] = useState(() => crypto.randomUUID())
  const page = isConnection ? TERMINAL_PAGE : `${TERMINAL_PAGE}?terminalSignIn=${nextId}`

  // A link alone must never authorize a terminal. Only a sign-in chosen in this tab for this code can finish it.
  const [returning] = useState(() => {
    const kept = readKeptCode()

    return !isConnection && !problem && !!returnId && kept?.code === code && kept.returnId === returnId
  })

  const answered = useRef(false)

  const end = (reason: TerminalEnd) => onEnd({ name: "ended", end: reason, isConnection })

  // Drop the return ID on arrival, even if the provider canceled or the account lookup failed.
  useEffect(() => keepCode(code, endsAt), [code, endsAt])

  const finishSignIn = useEffectEvent(() => void handleAnswer(true))
  useEffect(() => {
    if (returning && account && !accountError && !answered.current) {
      answered.current = true
      finishSignIn()
    }
  }, [returning, account, accountError])

  useTimeout(
    () => {
      // The server decides about an answer that is on its way.
      if (!isLoading && !isLeaving) {
        end("expired")
      }
    },
    lifeMs,
    { autoInvoke: true }
  )

  async function handleAnswer(isApproved: boolean) {
    setMessage(null)
    const { error } = await answer({ code, isApproved })

    if (error) {
      handleError(error)
    } else if (isApproved) {
      onEnd({ name: "signedIn" })
    } else {
      end("canceled")
    }
  }

  function handleError<Problem>(error: Problem) {
    const { reason } = findProblem(error)
    const { status } = describeError(error)

    if (reason === "used" || reason === "stopped") {
      end(reason)
    } else if (reason === "wrongCode") {
      end("expired")
    } else if (status === 401) {
      void findAccount()
    } else if (isConnection && status === 503) {
      onEnd({ name: "notAnswering" })
    } else {
      setMessage(reason === "otherPerson" ? OTHER_PERSON : words.failed)
    }
  }

  if (isSignedOut ? waysError : accountError) {
    return <NotWorking onRetry={isSignedOut ? findWays : findAccount} />
  }

  if ((returning && !originalArgs && !isSignedOut) || (isLoading && originalArgs?.isApproved)) {
    return <SignInLayout icon={<Spinner size="large" aria-hidden />} title="Signing in…" scene={<FirstScene />} />
  }

  return (
    <SignInLayout title={words.title} intro="Only if your terminal shows the same code." scene={<FirstScene />}>
      {isSignedOut && problem && <InlineMessage intent="error">{SIGN_IN_PROBLEMS[problem]}</InlineMessage>}
      {!isSignedOut && message && <InlineMessage intent="error">{message}</InlineMessage>}
      <TerminalCard code={code} terminal={terminal} />
      {isSignedOut ? (
        <SignInWays
          ways={ways}
          page={page}
          onChoose={() => keepCode(code, endsAt, isConnection ? undefined : nextId)}
          onEmail={() => location.assign(`/sign-in?${new URLSearchParams({ by: "email", page })}`)}
        />
      ) : (
        <Answers account={account} isCanceling={isLoading} isLeaving={isLeaving} onCancel={() => handleAnswer(false)}>
          {isConnection ? (
            <ConnectButton
              code={code}
              isLeaving={isLeaving}
              isDisabled={isLoading}
              onLeavingChange={setIsLeaving}
              onError={handleError}
            />
          ) : (
            <Button size="large" appearance="primary" disabledFocusable={isLoading} onClick={() => handleAnswer(true)}>
              Sign in
            </Button>
          )}
        </Answers>
      )}
    </SignInLayout>
  )
}

interface AnswersProps {
  /** Undefined while the server hasn't answered. */
  account: Account | undefined
  isCanceling: boolean
  /** GitHub is about to open, so nothing else is possible. */
  isLeaving: boolean
  onCancel: () => void
  /** The button that says yes. */
  children: ReactNode
}

function Answers({ account, isCanceling, isLeaving, onCancel, children }: AnswersProps) {
  const classes = useTerminalPageStyles()

  if (!account) {
    return (
      <Skeleton aria-label="Looking up your account" className={classes.buttons}>
        <SkeletonItem size={40} />
        <SkeletonItem size={40} />
      </Skeleton>
    )
  }

  return (
    <>
      <div className={classes.buttons}>
        {children}
        {!isLeaving && (
          <Button
            size="large"
            icon={isCanceling ? <Spinner size="tiny" aria-hidden /> : undefined}
            disabledFocusable={isCanceling}
            onClick={onCancel}
          >
            {isCanceling ? "Canceling…" : "Cancel"}
          </Button>
        )}
      </div>
      {!isLeaving && <CurrentAccount email={account.email} />}
    </>
  )
}

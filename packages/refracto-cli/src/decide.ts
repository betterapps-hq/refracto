import { findClosestNames } from "@better-apps/refracto/closestNames"
import { CommandError } from "@better-apps/refracto/commandError"
import type { StoryResult } from "@better-apps/refracto/contracts/runRecord"
import { isNamed } from "@better-apps/refracto/engine/namedStories"
import { listNewIssues } from "./issues.ts"

export interface DecisionFlags {
  json?: boolean
}

export interface IgnoreFlags extends DecisionFlags {
  reason?: string | undefined
  /** The rules that someone means, separated by commas. */
  rule?: string | undefined
}

export function readReason({ reason }: Pick<IgnoreFlags, "reason">): string {
  const why = reason?.trim()

  if (!why) {
    throw new CommandError('Give a reason, such as `--reason "Fix is planned"`.', { code: "reasonNeeded" })
  }

  return why
}

/** Reads the rules that someone named. Without any, they mean every new issue. */
export function readRules({ rule }: Pick<IgnoreFlags, "rule">): string[] | null {
  const rules = rule
    ?.split(",")
    .map((name) => name.trim())
    .filter(Boolean)

  return rules && rules.length > 0 ? rules : null
}

export function listIssues(results: readonly StoryResult[]) {
  return [...Map.groupBy(results, ({ storyId }) => storyId)].flatMap(([story, modes]) =>
    listNewIssues(modes).map(({ rule }) => ({ story, rule }))
  )
}

export function findStories(
  results: readonly StoryResult[],
  names: readonly string[],
  place?: { run: string; options: string }
): string[] {
  const found = findByName(results, names, place)
  const withMode = names.find((name) => !found.some(({ storyId }) => storyId === name))

  if (withMode !== undefined) {
    const { storyId } = found.find(({ key }) => key === withMode)!

    throw new CommandError(`This is always about every mode of a story. Use ${storyId}.`, { code: "invalidOption" })
  }

  return [...new Set(found.map(({ storyId }) => storyId))]
}

/** Finds results by story ID, which covers every mode, or by story ID and mode. */
export function findByName(
  results: readonly StoryResult[],
  names: readonly string[],
  { run, options } = { run: "The newest run", options: "" }
): StoryResult[] {
  const unknown = names.filter((name) => !results.some((result) => isNamed(result, [name])))

  if (unknown.length > 0) {
    // Someone who typed a mode wants a name with one.
    const known = results.map(({ key, storyId }) => (unknown[0]!.includes("/") ? key : storyId))
    const [closest] = unknown.length === 1 ? findClosestNames(unknown[0]!, known) : []
    const hint = closest ? `Did you mean ${closest}?` : "Use a story ID, such as button--primary."

    throw new CommandError(`${run} has no story named ${unknown.join(", ")}. ${hint}`, {
      code: "storyNotFound",
      next: `refracto status${options} --json`
    })
  }

  return results.filter((result) => isNamed(result, names))
}

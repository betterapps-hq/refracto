import { CommandError } from "@better-apps/refracto/commandError"
import { defineCommand } from "../defineCommand.ts"
import { readCount } from "../readOption.ts"
import { EXAMPLE_CAPTURE, PROJECT, RUN, STORIES } from "./sharedArguments.ts"

const UNDO = { type: "boolean", description: "Take your whole review back. Needs --run" } as const

interface UndoArguments {
  _: readonly string[]
  json?: boolean | undefined
  note?: string | undefined
  project?: string | undefined
  run?: string | undefined
}

async function takeBack({ _: names, json, note, project, run }: UndoArguments): Promise<void> {
  if (names.length > 0 || note !== undefined) {
    throw new CommandError("--undo takes your whole review back, so it only goes with --run and --project.", {
      code: "invalidOption"
    })
  }

  if (run === undefined) {
    throw new CommandError("--undo needs --run, because only a review in the dashboard can be taken back.", {
      code: "invalidOption",
      next: "refracto runs"
    })
  }

  const command = await import("../decideInDashboard.ts")

  return command.takeBackThere({ json, project, run })
}

export const status = defineCommand({
  description: "See how the newest run stands, and what is left to review",
  args: {
    run: RUN,
    all: { type: "boolean", description: "List every story to look at, and not only as many as fit" },
    project: PROJECT
  },
  run: async ({ args: { run, all, json, project } }) => {
    const [{ readOtherRun }, { reportOtherRun }] = await Promise.all([import("../otherRun.ts"), import("../status.ts")])

    return readOtherRun({ run, project }, (other) => reportOtherRun(other, { json, all }))
  }
})

export const show = defineCommand({
  description: "See one story: its pictures, its test, and its accessibility issues",
  args: {
    story: {
      type: "positional",
      required: true,
      description: `A story ID, or one with a mode, such as ${EXAMPLE_CAPTURE}`
    },
    area: { type: "string", valueHint: "number", description: "In a large picture, show another part that changed" },
    run: RUN,
    project: PROJECT
  },
  run: async ({ args: { area, json, project, run, story } }) => {
    const command = await import("../show.ts")

    return command.show(story, { json, area: readCount("area", area), run, project })
  }
})

export const approve = defineCommand({
  description: "Approve pictures",
  args: { stories: STORIES, undo: UNDO, run: RUN, project: PROJECT },
  run: async ({ args }) => {
    if (args.undo) {
      return takeBack(args)
    }

    const command = await import("../decideInDashboard.ts")

    return command.approveThere(args._, args)
  }
})

export const reject = defineCommand({
  description: "Reject pictures and new accessibility issues",
  args: {
    stories: STORIES,

    note: { type: "string", valueHint: "text", description: "What the author has to change. Needs --run" },
    undo: UNDO,
    run: RUN,
    project: PROJECT
  },
  run: async ({ args }) => {
    if (args.undo) {
      return takeBack(args)
    }

    const command = await import("../decideInDashboard.ts")

    return command.rejectThere(args._, args)
  }
})

export const ignore = defineCommand({
  description: "Ignore new accessibility issues, with a reason",
  args: {
    stories: STORIES,

    rule: { type: "string", valueHint: "rules", description: "The rules you mean, such as color-contrast,label" },
    reason: { type: "string", valueHint: "text", description: "Why you ignore them. Refracto always needs one" },
    run: RUN,
    project: PROJECT
  },
  run: async ({ args }) => {
    const command = await import("../decideInDashboard.ts")

    return command.ignoreThere(args._, args)
  }
})

export const flaky = defineCommand({
  description: "Set stories aside that change on their own",
  args: {
    stories: { ...STORIES, description: "Story IDs, such as button--primary" },
    off: { type: "boolean", description: "Take the mark off again" },
    run: RUN,
    project: PROJECT
  },
  run: async ({ args }) => {
    const command = await import("../decideInDashboard.ts")

    return command.markFlakyThere(args._, args)
  }
})

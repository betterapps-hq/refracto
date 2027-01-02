import { z } from "zod"
import { listOptions } from "../../packages/refracto-cli/src/checkOptions.ts"
import { refracto } from "../../packages/refracto-cli/src/commands/refracto.ts"
import { resolve, type AnyCommand } from "../../packages/refracto-cli/src/findCommand.ts"
import { COMMANDS } from "../../packages/refracto-container/src/commands.ts"

const arg = z.object({
  type: z.string(),
  alias: z.union([z.string(), z.array(z.string())]).optional(),
  required: z.boolean().optional(),
  default: z.json().optional(),
  name: z.string().optional()
})

/** Record executable flags, defaults and positional arguments independently of help formatting. */
export async function commands(bins: Record<string, string[]>) {
  const list: Record<string, { default?: string; args: Record<string, z.infer<typeof arg>>; flags: string[] }> = {}

  async function add(name: string, command: AnyCommand) {
    const args = (await resolve(command.args)) ?? {}
    const argsByName = z.record(z.string(), arg).parse(args)
    const children = await resolve(command.subCommands)
    list[name] = { default: await resolve(command.default), args: argsByName, flags: Object.keys(listOptions(args)) }

    for (const [key, entry] of Object.entries(children ?? {})) {
      await add(name + " " + key, await resolve(entry))
    }
  }

  await add("refracto", refracto)

  return { bins, commands: list, container: [...COMMANDS.keys()].sort() }
}

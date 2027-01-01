import { PassThrough } from "node:stream"
import { stripVTControlCharacters } from "node:util"
import { fullTerminal, otherTerminals } from "../src/fixtures/terminals.ts"
import { confirmSetup, pickCapture, pickStorybook } from "../src/setup/prompts.ts"

// Capture the first screen from the production prompt. Clack uses Node streams and cannot run in the browser.
async function render(
  prompt: (io: Parameters<typeof pickCapture>[0]) => Promise<string | boolean | symbol>,
  columns = fullTerminal.columns
) {
  const input = new PassThrough()
  const output = Object.assign(new PassThrough(), { columns, rows: 14, isTTY: true })
  const controller = new AbortController()
  let screen = ""
  output.setEncoding("utf8")
  output.on("data", (chunk: string) => {
    screen += chunk
  })
  const answer = prompt({ input, output, signal: controller.signal })
  const frame = screen
  controller.abort()
  await answer

  return frame
}

const folders = ["apps/admin", "apps/web", "packages/design-system"]
const many = Array.from({ length: 120 }, (_, i) => `packages/library-${String(i + 1).padStart(3, "0")}`)
const choose = await render((io) => pickStorybook(folders, io))

const frames = {
  choose,
  many: await render((io) => pickStorybook(many, io)),
  plain: stripVTControlCharacters(choose),
  narrow: await render((io) => pickStorybook(folders, io), otherTerminals.narrow.columns),
  capture: await render(pickCapture),
  captureNarrow: await render(pickCapture, otherTerminals.narrow.columns),
  confirm: await render(confirmSetup)
}

export type PromptFrames = typeof frames

process.stdout.write(JSON.stringify(frames))

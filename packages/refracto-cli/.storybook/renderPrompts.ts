import { PassThrough } from "node:stream"
import { stripVTControlCharacters } from "node:util"
import { fullTerminal, otherTerminals } from "../src/fixtures/terminals.ts"
import { confirmSetup, pickCapture, pickHosting, pickStorybooks } from "../src/setup/prompts.ts"

// Capture the first screen from the production prompt. Clack uses Node streams and cannot run in the browser.
async function render(
  prompt: (io: Parameters<typeof pickCapture>[0]) => Promise<string | string[] | boolean | symbol>,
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

const folders = [
  { folder: "apps/admin", name: "@acme/admin" },
  { folder: "apps/web", name: "@acme/web" },
  { folder: "packages/design-system", name: "@acme/design-system" }
]

const many = Array.from({ length: 120 }, (_, i) => ({ folder: `packages/library-${String(i + 1).padStart(3, "0")}` }))
const choose = await render((io) => pickStorybooks(folders, io))

const frames = {
  choose,
  many: await render((io) => pickStorybooks(many, io)),
  plain: stripVTControlCharacters(choose),
  narrow: await render((io) => pickStorybooks(folders, io), otherTerminals.narrow.columns),
  hosting: await render(pickHosting),
  hostingNarrow: await render(pickHosting, otherTerminals.narrow.columns),
  capture: await render(pickCapture),
  captureNarrow: await render(pickCapture, otherTerminals.narrow.columns),
  confirm: await render(confirmSetup)
}

export type PromptFrames = typeof frames

process.stdout.write(JSON.stringify(frames))

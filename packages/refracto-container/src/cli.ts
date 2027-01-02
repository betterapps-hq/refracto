#!/usr/bin/env node
import { COMMANDS } from "./commands.ts"

const [name = ""] = process.argv.slice(2)
const command = COMMANDS.get(name)

if (command) {
  try {
    process.stdout.write(`${await command()}\n`)
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`)
    process.exitCode = 1
  }
} else {
  process.stderr.write(
    [
      "Use one of these commands:",
      "  refracto-container fetch       get the image for screenshots, so that the first run doesn't have to",
      "  refracto-container build       build the image on this computer, even if it could be downloaded",
      "  refracto-container name        print the name that a built image gets",
      "  refracto-container published   print where this version's image can be downloaded, or fail if it can't",
      ""
    ].join("\n")
  )
  process.exitCode = 1
}

import { execFileSync } from "node:child_process"
import path from "node:path"
import { defineMain } from "@buildkitgg/storybook-config/main"

export default defineMain({
  stories: ["../src/screens/*.stories.tsx"],
  viteFinal(config) {
    // Clack reads color and Unicode support when Node loads it. Use the same terminal on every build.
    const env: NodeJS.ProcessEnv = { ...process.env, FORCE_COLOR: "1", TERM_PROGRAM: "vscode", TERM: "xterm-256color" }

    delete env.NO_COLOR

    const frames = execFileSync(process.execPath, [path.join(import.meta.dirname, "renderPrompts.ts")], {
      encoding: "utf8",
      env
    })

    return { ...config, define: { ...config.define, __INIT_PROMPTS__: frames } }
  }
})

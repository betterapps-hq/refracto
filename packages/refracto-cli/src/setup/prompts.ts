import { confirm, select, type CommonOptions } from "@clack/prompts"

export function pickStorybook(folders: readonly string[], io: CommonOptions = {}) {
  return select({
    ...io,
    message: "Which Storybook?",
    options: folders.map((folder) => ({ value: folder, label: folder || "." })),
    showInstructions: false
  })
}

export function pickCapture(io: CommonOptions = {}) {
  return select({
    ...io,
    message: "Where should Refracto process screenshots?",
    options: [
      { value: "refracto", label: "Refracto’s managed cloud (recommended)" },
      { value: "github", label: "GitHub Actions runners" },
      { value: "own", label: "Your own worker farm" }
    ],
    initialValue: "refracto",
    showInstructions: false
  })
}

export function confirmSetup(io: CommonOptions = {}) {
  return confirm({ ...io, message: "Apply these changes?", initialValue: true })
}

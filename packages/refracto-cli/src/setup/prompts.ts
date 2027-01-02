import { confirm, multiselect, select, type CommonOptions } from "@clack/prompts"

export function pickStorybooks(packages: readonly { folder: string; name?: string | null }[], io: CommonOptions = {}) {
  return multiselect({
    ...io,
    message: "Which packages should Refracto test?",
    options: packages.map(({ folder, name }) => ({
      value: folder || ".",
      label: name || folder || ".",
      ...(name && { hint: folder || "." })
    })),
    required: true
  })
}

export function pickHosting(io: CommonOptions = {}) {
  return select({
    ...io,
    message: "How do you want to use Refracto?",
    options: [
      { value: "managed", label: "Refracto’s managed cloud (recommended)" },
      { value: "self", label: "Self-hosted" }
    ],
    initialValue: "managed",
    showInstructions: false
  })
}

export function pickCapture(io: CommonOptions = {}, azure = false) {
  return select({
    ...io,
    message: "Where should screenshots be processed?",
    options: [
      { value: "refracto", label: "Your worker farm (recommended)" },
      azure ? { value: "azure", label: "Azure Pipelines" } : { value: "github", label: "GitHub Actions" }
    ],
    initialValue: "refracto",
    showInstructions: false
  })
}

export function confirmSetup(io: CommonOptions = {}) {
  return confirm({ ...io, message: "Apply these changes?", initialValue: true })
}

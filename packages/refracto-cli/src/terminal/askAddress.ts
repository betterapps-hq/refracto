import { isCancel, text } from "@clack/prompts"

export async function askAddress(label: string, accepts: (value: string) => boolean, hint: string) {
  const answer = await text({
    message: label,
    placeholder: "Leave blank to cancel",
    validate(value) {
      const address = value?.trim()

      return address && !accepts(address) ? hint : undefined
    }
  })

  return isCancel(answer) ? null : answer.trim() || null
}

import { z } from "zod"

const KEY = "refracto-terminal-code"

const keptSchema = z.object({ code: z.string(), endsAt: z.number(), returnId: z.string().optional() })

/** Keeps the code while someone signs in, because the way back has no room for it. Only this tab can read it. */
export function keepCode(code: string, endsAt: number, returnId?: string) {
  sessionStorage.setItem(KEY, JSON.stringify({ code, endsAt, returnId }))
}

export function readKeptCode(now = Date.now()) {
  const { data: kept } = keptSchema.safeParse(JSON.parse(sessionStorage.getItem(KEY) ?? "null"))

  return kept && kept.endsAt > now ? kept : null
}

export function forgetCode() {
  sessionStorage.removeItem(KEY)
}

import { z } from "zod"

export const viewportSchema = z.object({ width: z.int().positive(), height: z.int().positive() })

export const modeSchema = z.object({
  viewport: viewportSchema,
  colorScheme: z.enum(["light", "dark"]).optional(),
  globals: z.record(z.string(), z.string()).optional(),
  accessibility: z.boolean().optional()
})

/** The modes in the results of a run. Drops settings that only another version of Refracto knows. */
export const modesSchema = z.record(z.string(), modeSchema)

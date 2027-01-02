/** A JSON Schema of draft 2020-12, which is what OpenAPI 3.1 describes values with. */
import type { z } from "zod"

export type JsonSchema = z.core.JSONSchema.JSONSchema

const isNull = (schema: JsonSchema) => schema.type === "null"

/** The texts a schema allows when it only lists them, or `null`. */
function textsOf({ type, const: only, enum: some, ...rest }: JsonSchema): (string | number | boolean | null)[] | null {
  if (type !== "string" || Object.keys(rest).length > 0) {
    return null
  }

  return some ?? (only === undefined ? null : [only])
}

export const textIn = (texts: readonly (string | number | boolean | null)[]): JsonSchema =>
  texts.length === 1 ? { type: "string", const: texts[0] } : { type: "string", enum: [...texts] }

function orNull(schema: JsonSchema): JsonSchema {
  const { type, const: only, enum: some = only === undefined ? undefined : [only], ...rest } = schema

  return type && !Array.isArray(type)
    ? { type: [type, "null"], ...(some && { enum: [...some, null] }), ...rest }
    : { anyOf: [schema, { type: "null" }] }
}

const isOnly = (schema: JsonSchema, value: boolean) => schema.type === "boolean" && schema.const === value

/** One schema for a value that fits any of several: each once, texts in one list, and `null` next to its type. */
export function anyOf(options: readonly JsonSchema[]): JsonSchema {
  const each = options.flatMap((option) => (option.anyOf && Object.keys(option).length === 1 ? option.anyOf : [option]))
  const isEither = [true, false].every((value) => each.some((option) => isOnly(option, value)))

  const flat: JsonSchema[] = isEither
    ? [...each.filter((option) => !isOnly(option, true) && !isOnly(option, false)), { type: "boolean" }]
    : each

  const texts = new Set(flat.flatMap((option) => textsOf(option) ?? []))
  const rest = flat.filter((option) => !isNull(option) && !textsOf(option))
  const all = [...(texts.size > 0 ? [textIn([...texts])] : []), ...rest]

  const [first = { type: "null" }, ...others] = [
    ...new Map(all.map((option) => [JSON.stringify(option), option])).values()
  ]

  const hasNull = flat.some(isNull)

  if (others.length === 0) {
    return hasNull && !isNull(first) ? orNull(first) : first
  }

  return { anyOf: [first, ...others, ...(hasNull ? [{ type: "null" } satisfies JsonSchema] : [])] }
}

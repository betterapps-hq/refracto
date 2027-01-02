// Reads what a call answers from its TypeScript type, as JSON carries it: a `Date` is text, and a function is left out.
import { SymbolFlags, type Checker, type Symbol, type Type } from "typescript/sync"
import { anyOf, textIn, type JsonSchema } from "./jsonSchema.ts"

export interface TypeReader {
  /** A value's schema, or `null` for one JSON leaves out. Types with a name go into `schemas`. */
  read(type: Type): JsonSchema | null
  /** The schemas of the named types that were read, by name. */
  schemas: Record<string, JsonSchema>
}

const isIntrinsic = (type: Type, ...names: string[]) => type.isIntrinsicType() && names.includes(type.intrinsicName)
const isNothing = (type: Type) => isIntrinsic(type, "undefined", "void")

/** The types a value can have, without `undefined`. */
const optionsOf = (type: Type): readonly Type[] =>
  (type.isUnionType() ? type.getTypes() : [type]).filter((option) => !isNothing(option))

/** Whether a value can be left out. */
const isOptional = (type: Type): boolean => isNothing(type) || (type.isUnionType() && type.getTypes().some(isNothing))

/** Whether a field has a `?`. When it's `unknown`, that's the only sign that it can be left out. */
// oxlint-disable-next-line no-bitwise -- A symbol's flags are bits.
const isMarkedOptional = ({ flags }: Symbol) => (flags & SymbolFlags.Optional) !== 0

const oneLine = (text: string) =>
  text
    .replace(/\{@link(?:code|plain)?\s+([^}|\s]+)[^}]*\}/g, "$1")
    .replace(/\s+/g, " ")
    .trim()

const describe = (symbol: Symbol, checker: Checker) => {
  const description = oneLine(symbol.getDocumentationComment(checker))

  return description ? { description } : {}
}

/** The items of a list or a tuple, one type for each place, or `null` for anything else. */
function itemsOf(type: Type, checker: Checker): readonly Type[] | null {
  return type.isTypeReference() && (checker.isArrayType(type) || checker.isTupleType(type))
    ? checker.getTypeArguments(type)
    : null
}

/** Whether a symbol is TypeScript's own, such as `Date` or `Record`. */
const isBuiltIn = (symbol: Symbol) => symbol.declarations.some(({ path }) => /(^|[\\/])lib\.[\w.]+\.d\.ts$/.test(path))

export function createTypeReader(checker: Checker): TypeReader {
  const schemas: Record<string, JsonSchema> = {}
  const names = new Map<string, Type>()
  /** Names that stand for several types, such as `Page<Item>` with other items. They're written out where they're used. */
  const shared = new Set<string>()

  function nameOf(type: Type): Symbol | undefined {
    const symbol = type.getAliasSymbol() ?? (type.isClassOrInterface() ? type.getSymbol() : undefined)

    return symbol && !isBuiltIn(symbol) && !shared.has(symbol.name) ? symbol : undefined
  }

  function readNamed(symbol: Symbol, type: Type): JsonSchema {
    const name = symbol.declarations.some((d) => d.path.replaceAll("\\", "/").includes("/contracts/"))
      ? symbol.declarations[0]?.path.split(/[\\/]/).at(-1)?.split(".")[0]?.toLowerCase() + "-" + symbol.name
      : symbol.name

    const known = names.get(name)

    if (known && known.id !== type.id) {
      if (known.getSymbol()?.id === symbol.id && !type.isTypeReference() && !type.getAliasSymbol()) {
        return { $ref: "#/components/schemas/" + name }
      }

      if (known.getAliasSymbol()?.id === symbol.id || known.getSymbol()?.id === symbol.id) {
        shared.add(symbol.name)
        names.delete(name)

        return readValue(type) ?? {}
      }

      throw new Error(
        `Two types are named ${name}: ${checker.typeToString(known)} and ${checker.typeToString(type)}. Name one of them apart.`
      )
    }

    names.set(name, type)

    if (!schemas[name]) {
      // Filled in below. It's there first, so a type that holds itself ends.
      const schema: JsonSchema = (schemas[name] = {})
      Object.assign(schema, describe(symbol, checker), readValue(type))
    }

    return { $ref: `#/components/schemas/${name}` }
  }

  function readObject(type: Type): JsonSchema {
    const properties: Record<string, JsonSchema> = {}
    const required: string[] = []

    for (const property of type.getProperties()) {
      const value = checker.getTypeOfSymbol(property)
      const schema = read(value)

      if (schema) {
        properties[property.name] = { ...schema, ...describe(property, checker) }

        if (!isOptional(value) && !isMarkedOptional(property)) {
          required.push(property.name)
        }
      }
    }

    const rest = type.getStringIndexType()
    const others = rest && read(rest)

    return {
      type: "object",
      ...(Object.keys(properties).length > 0 && { properties }),
      ...(required.length > 0 && { required }),
      ...(others && { additionalProperties: others })
    }
  }

  function readValue(type: Type): JsonSchema | null {
    if (type.isUnionType()) {
      const options = optionsOf(type).flatMap<JsonSchema>((option) => read(option) ?? [])

      return options.length > 0 ? anyOf(options) : null
    }

    const wrapper = type.getSymbol()?.name

    if (type.isTypeReference() && (wrapper === "StreamedList" || wrapper === "ListedByKey")) {
      const first = checker.getTypeArguments(type)[0]
      const item = (first && read(first)) || {}

      return wrapper === "StreamedList"
        ? { type: "array", items: item }
        : { type: "object", additionalProperties: item }
    }

    const items = itemsOf(type, checker)

    if (items) {
      const schemasOf = items.map((item) => read(item) ?? {})

      return checker.isTupleType(type)
        ? { type: "array", prefixItems: schemasOf, items: false, minItems: items.length, maxItems: items.length }
        : { type: "array", items: schemasOf[0] ?? {} }
    }

    // Text with a mark on it, such as `string & {}`, is still text.
    if (type.isIntersectionType() && type.getTypes().some((part) => isIntrinsic(part, "string"))) {
      return { type: "string" }
    }

    return type.getCallSignatures().length > 0 ? null : readObject(type)
  }

  function read(type: Type): JsonSchema | null {
    if (type.isStringLiteralType()) {
      return textIn([type.value])
    }

    if (type.isBooleanLiteralType() || type.isNumberLiteralType()) {
      return { type: type.isNumberLiteralType() ? "number" : "boolean", const: type.value }
    }

    if (type.isTemplateLiteralType()) {
      return { type: "string" }
    }

    for (const name of ["string", "number", "boolean", "null"] as const) {
      if (isIntrinsic(type, name)) {
        return { type: name }
      }
    }

    // The app's own data, which can be any JSON.
    if (isIntrinsic(type, "unknown", "any") || type.getAliasSymbol()?.name === "JsonValue") {
      return {}
    }

    if (type.isIntrinsicType() && !type.isUnionType()) {
      return null
    }

    if (type.getSymbol()?.name === "Date") {
      return { type: "string", format: "date-time" }
    }

    const symbol = nameOf(type)

    return symbol ? readNamed(symbol, type) : readValue(type)
  }

  return { read, schemas }
}

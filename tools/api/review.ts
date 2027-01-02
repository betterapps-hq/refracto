import {
  isArrayLiteralExpression,
  isCallExpression,
  isPropertyAccessExpression,
  isStringLiteral,
  type Node,
  type SourceFile
} from "typescript/ast"
import type { Checker } from "typescript/sync"
import { z } from "zod"
import { checksSchema } from "../../packages/refracto/src/checks.ts"
import * as schemas from "../../packages/refracto/src/review/schemas.ts"
import type { JsonSchema } from "./jsonSchema.ts"
import type { TypeReader } from "./typeReader.ts"

const validators = new Map<string, z.ZodType>([["checksSchema", checksSchema]])

for (const [name, value] of Object.entries(schemas)) {
  if (value instanceof z.ZodType) {
    validators.set(name, value)
  }
}

export function input(schema: z.ZodType): JsonSchema {
  const { $schema: _, ...json } = z.toJSONSchema(schema, { io: "input" })

  return json
}

function visit(node: Node, inspect: (n: Node) => void) {
  inspect(node)
  node.forEachChild((child) => {
    visit(child, inspect)
  })
}

export interface Operation {
  alternate?: Operation
  method: string
  path: string
  summary: string
  body?: JsonSchema
  response?: JsonSchema
  media?: string
  output?: string
  query?: Record<string, JsonSchema | boolean>
  status?: number
  errors?: number[]
  extra?: number[]
  required?: string[]
  headers?: Record<string, JsonSchema>
  auth?: "bearer" | "either" | "hook" | "public"
}

/** Read the actual ts-pattern routes, Zod request parsers and the types the handlers serialize. */
export function reviewRoutes(file: SourceFile, checker: Checker, reader: TypeReader) {
  const operations: Operation[] = []
  const text = (node: Node) => node.getText(file)
  visit(file, (node) => {
    if (
      !isCallExpression(node) ||
      !isPropertyAccessExpression(node.expression) ||
      text(node.expression.name) !== "with"
    ) {
      return
    }

    const [pattern, handler] = node.arguments

    if (!pattern || !handler || !isArrayLiteralExpression(pattern)) {
      throw new Error("Unknown review route " + text(node))
    }

    const [verb, ...parts] = pattern.elements

    if (!verb) {
      throw new Error("Missing method")
    }

    const methods = isCallExpression(verb) ? verb.arguments : [verb]

    const verbs = methods.map((item) => {
      if (!isStringLiteral(item)) {
        throw new Error("Expected a literal HTTP method")
      }

      return item.text
    })

    if (!verbs.length) {
      throw new Error("Missing HTTP method")
    }

    const names = new Map(
      Object.entries({
        runs: "runId",
        projects: "projectId",
        stories: "storyId",
        people: "personId",
        rules: "ruleId",
        teams: "teamId",
        pictures: "hash",
        previews: "hash",
        messages: "messageId",
        conversations: "conversationId",
        domains: "domain"
      })
    )

    const segments = parts.map((item, i) => {
      if (isStringLiteral(item)) {
        return item.text
      }

      if (text(item) !== "P.string") {
        throw new Error("Unsupported route segment " + text(item))
      }

      if (i === 3 && text(parts[0]!) === '"teams"' && text(parts[i - 1]!) === '"projects"') {
        return "{memberProjectId}"
      }

      const previous = parts[i - 1]

      return "{" + (previous && isStringLiteral(previous) ? (names.get(previous.text) ?? "id") : "id") + "}"
    })

    const global =
      (segments[0] === "invitations" && segments.length > 1) ||
      [
        "projects",
        "new-project",
        "organizations",
        "new-organization",
        "capture-service",
        "accounts",
        "repositories"
      ].includes(segments[0] ?? "")

    const path = (global ? "/" : "/projects/{projectId}/") + segments.join("/")

    // The scoped route above already represents the single-project review-access handler.
    if (segments[0] === "review-access") {
      return
    }

    const query: Record<string, JsonSchema | boolean> = {}
    const operation: Operation = { method: "", path, summary: "", query, errors: [422] }
    visit(handler, (call) => {
      if (!isCallExpression(call)) {
        return
      }

      const target = text(call.expression)
      const arg = call.arguments[0]

      if (target.startsWith("source.") && !operation.summary) {
        operation.summary = target.slice(7).replaceAll(/[A-Z]/g, (l) => " " + l.toLowerCase())
      }

      if (target === "done") {
        operation.response = { type: "object", properties: {} }
      }

      if (target === "sendPicture") {
        operation.output = "image/png"
        operation.response = { type: "string", format: "binary" }
      }

      if (!arg) {
        return
      }

      if (target === "readBody") {
        const parser = validators.get(text(arg))

        if (!parser) {
          throw new Error("No input schema for " + text(arg))
        }

        operation.body = input(parser)
      }

      if (target === "searchParams.get" && isStringLiteral(arg)) {
        query[arg.text] = { type: "string" }
      }

      if (target.endsWith("Schema.parse") && text(arg).includes("searchParams")) {
        const parser = validators.get(target.slice(0, -6))

        if (!parser) {
          throw new Error("No query validator for " + target)
        }

        const schema = input(parser)
        Object.assign(query, schema.properties)

        if (schema.required) {
          operation.required = schema.required
        }
      }

      if (["Response.json", "streamJson", "jsonOrMissing"].includes(target) && !operation.response) {
        const type = checker.getTypeAtLocation(arg)

        if (type) {
          operation.response = reader.read(target === "jsonOrMissing" ? checker.getNonNullableType(type) : type) ?? {}
        }
      }
    })

    if (path === "/projects/{projectId}/runs" && verbs.includes("GET")) {
      Object.assign(query, input(schemas.runSearchSchema).properties)
    }

    if (!operation.response) {
      throw new Error("No response for " + path)
    }

    for (const method of verbs) {
      operations.push({ ...operation, method, summary: operation.summary || method + " " + segments.join(" ") })
    }
  })

  if (!operations.length) {
    throw new Error("Review router has no HTTP operations")
  }

  return operations.reverse()
}

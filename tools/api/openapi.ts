import { resolve } from "node:path"
import { API } from "typescript/sync"
import type { JsonSchema } from "./jsonSchema.ts"
import { publishingRoutes, farmRoutes } from "./resources.ts"
import { reviewRoutes, type Operation } from "./review.ts"
import { createTypeReader } from "./typeReader.ts"

const json = "application/json"
const session = { session: [] }
const bearer = { bearer: [] }

const content = (schema: JsonSchema, media = json) =>
  Object.fromEntries((media === "image/png" ? [media, "image/webp"] : [media]).map((name) => [name, { schema }]))

function responses(route: Operation) {
  const result: Record<string, { description: string; content?: ReturnType<typeof content> }> = {}

  for (const code of [400, 401, 403, 404, 409, ...(route.errors ?? [])]) {
    result[code] = { description: "Request failed" }
  }

  for (const code of route.extra ?? []) {
    result[code] = { description: "Accepted" }
  }

  result[route.status ?? 200] = {
    description: route.summary,
    ...(route.response && { content: content(route.response, route.output) })
  }

  return result
}

function document(name: string, routes: Operation[], schemas: Record<string, JsonSchema>, farm = false) {
  const paths: Record<
    string,
    Record<
      string,
      {
        summary: string
        parameters: unknown[]
        security: unknown[]
        responses: ReturnType<typeof responses>
        requestBody?: { required: boolean; content: ReturnType<typeof content> }
      }
    >
  > = {}

  for (const route of routes.sort((a, b) => a.path.localeCompare(b.path, "en"))) {
    const path = (paths[route.path] ??= {})
    const method = route.method.toLowerCase()

    if (path[method]) {
      throw new Error("Duplicate operation " + method + " " + route.path)
    }

    const params = [...route.path.matchAll(/\{(\w+)\}/g)].map(([, key]) => ({
      name: key,
      in: "path",
      required: true,
      schema: { type: "string" }
    }))

    const parameters = [
      ...params,
      ...Object.entries(route.query ?? {}).map(([key, schema]) => ({
        name: key,
        in: "query",
        required: route.required?.includes(key) ?? false,
        schema,
        ...(key === "folder" && { allowEmptyValue: true })
      })),
      ...Object.entries(route.headers ?? {}).map(([key, schema]) => ({ name: key, in: "header", schema }))
    ]

    const security = {
      public: [],
      hook: [{ azureHook: [] }],
      either: [session, bearer],
      bearer: [bearer],
      session: [session]
    }[route.auth ?? "session"]

    const body = route.body && content(route.body, route.media)

    if (body && route.alternate?.body) {
      Object.assign(body, content(route.alternate.body, route.alternate.media))
    }

    path[method] = {
      summary: route.summary,
      security,
      parameters,
      ...(body && { requestBody: { required: true, content: body } }),
      responses: responses(route)
    }
  }

  const server = farm
    ? {
        url: "/{organization}/{project}",
        variables: { organization: { default: "organization" }, project: { default: "project" } }
      }
    : { url: "/api" }

  return {
    openapi: "3.1.0",
    info: { title: "Refracto " + name, version: "latest" },
    servers: [server],
    paths,
    components: {
      securitySchemes: {
        bearer: { type: "http", scheme: "bearer" },
        ...(!farm && {
          azureHook: { type: "http", scheme: "basic" },
          session: { type: "apiKey", in: "cookie", name: "__Host-refracto-session" }
        })
      },
      schemas
    }
  }
}

export function openApi() {
  using api = new API()
  const config = resolve("packages/refracto/tsconfig.json")
  const project = api.createSnapshot({ openProjects: [config] }).getConfiguredProject(config)

  if (!project) {
    throw new Error("Cannot open the Refracto TypeScript project")
  }

  const { checker, program } = project

  function source(path: string) {
    const file = program.getSourceFile(resolve("packages/refracto/src/" + path + ".ts"))

    if (!file) {
      throw new Error("No source file for " + path)
    }

    return file
  }

  function types() {
    const reader = createTypeReader(checker)

    function read(path: string, name: string) {
      const module = checker.getSymbolAtLocation(source(path))
      const symbol = module && checker.getExportsOfModule(module).find((entry) => entry.name === name)
      const schema = symbol && reader.read(checker.getDeclaredTypeOfSymbol(symbol))

      if (!schema) {
        throw new Error("No serializable type for " + path + " " + name)
      }

      return schema
    }

    return { reader, read }
  }

  const dashboard = types()
  const review = reviewRoutes(source("review/handleRequest"), checker, dashboard.reader)
  const publishing = publishingRoutes(dashboard.read)
  // CI posts NDJSON to the same resource where a reviewer starts a run with JSON.
  const create = (route: Operation) => route.path === "/projects/{projectId}/runs" && route.method === "POST"
  const manual = review.find(create)
  const completed = publishing.find(create)

  if (!manual?.body || !completed?.body) {
    throw new Error("Expected both run request formats")
  }

  const routes = [...review, ...publishing.filter((route) => !create(route))]
  const farm = types()

  return {
    dashboard: document(
      "dashboard",
      routes.map((route) =>
        route === manual
          ? {
              ...route,
              summary: "Start or publish a run",
              auth: "either",
              query: completed.query,
              extra: [201],
              alternate: completed
            }
          : route
      ),
      dashboard.reader.schemas
    ),
    farm: document("capture farm", farmRoutes(farm.read), farm.reader.schemas, true)
  }
}

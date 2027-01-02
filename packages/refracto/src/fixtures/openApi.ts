import { readFileSync } from "node:fs"
import { URLPattern } from "node:url"
import { z } from "zod"

const operation = z.object({ responses: z.record(z.string(), z.unknown()) })

const document = z.object({
  servers: z.tuple([z.object({ url: z.string() })]),
  paths: z.record(z.string(), z.record(z.string(), operation))
})

/** Check real client requests against the committed contract, independently of the report generator. */
export function contractFor(service: "dashboard" | "farm") {
  const location = new URL("../../../../api-reports/better-apps-refracto-" + service + ".openapi.json", import.meta.url)
  const spec = document.parse(JSON.parse(readFileSync(location, "utf8")))

  const paths = Object.entries(spec.paths).map(([path, methods]) => {
    const pathname = (spec.servers[0].url + path).replace("{key}", "*").replaceAll(/\{(\w+)\}/g, ":$1")

    return { pattern: new URLPattern({ pathname }), methods }
  })

  return (request: Request, response?: Response) => {
    const match = paths.find(({ pattern }) => pattern.test(request.url))
    const route = match?.methods[request.method.toLowerCase()]
    const name = request.method + " " + new URL(request.url).pathname

    if (!route) {
      throw new Error("Undocumented operation: " + name)
    }

    if (response && !Object.hasOwn(route.responses, response.status)) {
      throw new Error("Undocumented response: " + name + " " + response.status)
    }
  }
}

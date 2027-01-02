import { execFileSync } from "node:child_process"
import { existsSync, globSync, mkdtempDisposableSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { dirname, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { CompilerState, Extractor, ExtractorConfig, ExtractorLogLevel } from "@microsoft/api-extractor"
import { z } from "zod"

const definition = z.object({ types: z.string() })

interface Package {
  name: string
  private?: boolean
  exports?: Record<string, string>
  publishConfig?: {
    exports?: Record<string, null | string | { types: string }>
    bin?: Record<string, string>
  }
}

const tsc = fileURLToPath(new URL("bin/tsc", import.meta.resolve("typescript/package.json")))
const output = resolve("dist/api-models")

const display = (name: string) => name.replace("@better-apps/", "better-apps-")

/** The Cloudflare package bundles JavaScript. Extract declarations from the corresponding source entry. */
function entries(pkg: Package, dir: string) {
  const paths = pkg.publishConfig?.exports ?? pkg.exports ?? {}
  const result = new Map<string, string>()
  const patterns = Object.keys(paths).sort((a, b) => b.split("*")[0]!.length - a.split("*")[0]!.length)

  for (const [key, entry] of Object.entries(paths)) {
    if (entry === null || key === "./package.json") {
      continue
    }

    const declared = definition.safeParse(entry).data?.types ?? pkg.exports?.[key]

    if (!declared) {
      throw new Error("Missing source export for " + pkg.name + " " + key)
    }

    const path = declared.replace(/^\.\/(?:dist|src)\//, "").replace(/(?<!\.d)\.ts$/, ".d.ts")

    if (!path.endsWith(".d.ts")) {
      throw new Error("No typed source for " + pkg.name + " " + key)
    }

    if (!key.includes("*")) {
      result.set(key, resolve(dir, path))
      continue
    }

    const [prefix = "", suffix = ""] = path.split("*")
    const matches = globSync(path.replace("*", "**/*"), { cwd: dir }).sort()

    for (const file of matches) {
      const match = file.replaceAll("\\", "/").slice(prefix.length, -suffix.length)
      const subpath = key.replace("*", match)

      if (
        patterns.find(
          (pattern) => subpath === pattern || (pattern.endsWith("*") && subpath.startsWith(pattern.slice(0, -1)))
        ) === key
      ) {
        result.set(subpath, resolve(dir, file))
      }
    }

    if (!matches.length) {
      throw new Error("No declarations matched " + path)
    }
  }

  return result
}

export function extract(save: (file: string, content: string) => void) {
  execFileSync(process.execPath, [tsc, "-p", "tools/api/tsconfig.json"], { stdio: "inherit" })
  mkdirSync(output, { recursive: true })
  const models = []
  let success = true
  const bins: Record<string, string[]> = {}
  using declarations = mkdtempDisposableSync(resolve("dist/api-types-"))
  const paths: Record<string, string[]> = {}

  // Other packages import core types. Resolve them against the fresh declarations.
  const core = resolve("packages/refracto/package.json")

  const manifests = globSync("packages/*/package.json")
    .map((path) => resolve(path))
    .sort()

  for (const manifest of [core, ...manifests.filter((path) => path !== core)]) {
    const pkg: Package = JSON.parse(readFileSync(manifest, "utf8"))

    if (pkg.private) {
      continue
    }

    const bin = Object.keys(pkg.publishConfig?.bin ?? {})

    if (bin.length) {
      bins[pkg.name] = bin
    }

    if (!pkg.publishConfig?.exports && !pkg.exports) {
      if (!bin.length) {
        throw new Error("No API found in " + pkg.name)
      }

      continue
    }

    const folder = resolve(dirname(manifest))

    const project = resolve(
      folder,
      existsSync(resolve(folder, "tsconfig.api.json")) ? "tsconfig.api.json" : "tsconfig.build.json"
    )

    // Use a fresh declaration tree. A deleted wildcard export must not survive through a previous release build.
    const dir = resolve(declarations.path, display(pkg.name))
    execFileSync(process.execPath, [tsc, "-p", project, "--declaration", "--emitDeclarationOnly", "--outDir", dir], {
      stdio: "inherit"
    })
    const points = entries(pkg, dir)
    const reports = resolve(dir, "reports")
    mkdirSync(reports, { recursive: true })
    paths[pkg.name + "/*"] = [dir.replaceAll("\\", "/") + "/*.d.ts"]

    if (points.has(".")) {
      paths[pkg.name] = [points.get(".")!]
    }

    let compilerState: CompilerState | undefined

    for (const [entryPoint, mainEntryPointFilePath] of points) {
      const slug = display(pkg.name) + (entryPoint === "." ? "" : "--" + entryPoint.slice(2).replaceAll("/", "--"))
      const report = slug + ".api.md"

      const model = slug + ".api.json"

      const config = ExtractorConfig.prepare({
        configObjectFullPath: undefined,
        packageJsonFullPath: resolve(manifest),
        configObject: {
          projectFolder: dir,
          mainEntryPointFilePath,
          compiler: {
            overrideTsconfig: {
              compilerOptions: {
                target: "ES2022",
                module: "ESNext",
                moduleResolution: "Bundler",
                strict: true,
                skipLibCheck: true,
                types: ["node"],
                paths,
                jsx: "react-jsx"
              },
              files: [mainEntryPointFilePath]
            },
            skipLibCheck: true
          },
          apiReport: {
            enabled: true,
            reportFileName: slug,
            reportFolder: reports,
            reportTempFolder: resolve("dist/api-report-temp")
          },
          docModel: { enabled: true, apiJsonFilePath: resolve(output, model) },
          dtsRollup: { enabled: false },
          tsdocMetadata: { enabled: false },
          messages: {
            extractorMessageReporting: {
              default: { logLevel: ExtractorLogLevel.Warning },
              "ae-missing-release-tag": { logLevel: ExtractorLogLevel.None },
              "ae-undocumented": { logLevel: ExtractorLogLevel.None },
              "ae-forgotten-export": { logLevel: ExtractorLogLevel.Warning, addToApiReportFile: true }
            }
          }
        }
      })

      compilerState ??= CompilerState.create(config, { additionalEntryPoints: [...points.values()] })

      const result = Extractor.invoke(config, {
        compilerState,
        localBuild: true,
        showVerboseMessages: false,
        messageCallback(message) {
          if (message.messageId === "console-api-report-created" || message.messageId === "console-preamble") {
            message.logLevel = ExtractorLogLevel.None
            message.handled = true
          }
        }
      })

      if (!result.succeeded || result.warningCount) {
        success = false
      }

      const text = readFileSync(resolve(reports, report), "utf8").replaceAll(
        declarations.path.replaceAll("\\", "/") + "/",
        ""
      )

      save(report, text)
      models.push({ package: pkg.name, entryPoint, model, report: "api-reports/" + report })
    }

    process.stdout.write(pkg.name + ": " + points.size + " entry points\n")
  }

  if (!models.length) {
    throw new Error("No public declarations found")
  }

  writeFileSync(resolve(output, "index.json"), JSON.stringify(models, null, 2) + "\n")

  return { success, bins }
}

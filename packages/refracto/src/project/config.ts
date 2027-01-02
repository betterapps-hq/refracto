import path from "node:path"
import { pathToFileURL } from "node:url"
import { lilconfig } from "lilconfig"
import { z } from "zod"
import { json } from "../adapters/json.ts"
import { junit } from "../adapters/junit.ts"
import { localFolder } from "../adapters/localFolder.ts"
import { localObjects } from "../adapters/localObjects.ts"
import { localRunner } from "../adapters/localRunner.ts"
import { runsIn } from "../adapters/objectStorage.ts"
import type { RefractoConfig } from "../config.ts"
import { browserModes } from "../contracts/browserModes.ts"
import { browsers, type CaptureModes } from "../contracts/captureMode.ts"
import type { Stabilizer } from "../contracts/stabilizer.ts"
import { writeFunction } from "../engine/pageStabilizers.ts"
import { isBuiltIn, listStabilizers } from "../engine/stabilizers/list.ts"
import { farmAt } from "../farm/farmAt.ts"
import { captureAddress, captureReader, captureFarm } from "./captureFarm.ts"
import { DATA_DIR } from "./dataDir.ts"
import { modeSchema, viewportSchema } from "./modeSchema.ts"
import { readPackageFile } from "./packageFile.ts"
import { storedBaselines } from "./storedBaselines.ts"

type Optional = "projectId" | "dashboard" | "buildScript" | "farm" | "storybooks" | "workers"

export type ResolvedConfig = Required<Omit<RefractoConfig, Optional | "browsers" | "modes">> &
  Pick<RefractoConfig, Optional> & {
    modes: CaptureModes
    /** Relative to the project, or null when it has none. */
    configFile: string | null
    onGithub?: boolean
  }

const adapter = <T extends { name: string }>() =>
  z.custom<T>((value) => value instanceof Object && "name" in value, "Expected an adapter object.")

const moment = <Name extends keyof Stabilizer>() =>
  z
    .custom<NonNullable<Stabilizer[Name]>>(
      (value) => value instanceof Function && writeFunction(value) !== null,
      // Without `abort: false`, the union below replaces this message with "Invalid input".
      { message: "Expected a function that the browser can run on its own.", abort: false }
    )
    .optional()

const stabilizerSchema = z.strictObject({
  beforePage: moment<"beforePage">(),
  whenFinished: moment<"whenFinished">(),
  beforePicture: moment<"beforePicture">(),
  isStill: moment<"isStill">(),
  whenChanged: moment<"whenChanged">(),
  beforeAccessibilityCheck: moment<"beforeAccessibilityCheck">()
})

const stabilizersSchema = z.record(z.string(), z.union([z.literal(false), stabilizerSchema])).check((context) => {
  for (const [name, setting] of Object.entries(context.value)) {
    const problem = findNameProblem(name, setting === false)

    if (problem) {
      context.issues.push({ code: "custom", input: setting, path: [name], message: problem })
    }
  }
})

function findNameProblem(name: string, isOff: boolean): string | null {
  if (isOff && !isBuiltIn(name)) {
    return `Refracto has no stabilizer named "${name}" to turn off. It has ${Object.keys(listStabilizers()).join(", ")}.`
  }

  return !isOff && isBuiltIn(name)
    ? `Refracto has a stabilizer named "${name}" already. Give yours another name. To turn off Refracto's, use \`false\`.`
    : null
}

const browserList = z
  .array(z.enum(browsers))
  .min(1, "Choose at least one browser.")
  .refine((names) => new Set(names).size === names.length, "List each browser only once.")
  .optional()

const configSchema = z.strictObject({
  browsers: browserList,
  projectId: z
    .string()
    .regex(/^[a-z0-9]{1,20}$/)
    .optional(),
  dashboard: z.string().optional(),
  project: z.string().min(1).optional(),
  // In a config, an unknown setting is a typing mistake.
  modes: z
    .record(z.string(), modeSchema.extend({ browsers: browserList, viewport: viewportSchema.strict() }).strict())
    .refine(
      (modes) => Object.keys(modes).every((name) => /^[\w-]+$/.test(name)),
      "Use only letters, numbers, dashes, and underscores in a mode name."
    )
    .refine((modes) => Object.keys(modes).length > 0, "Add at least one mode, or leave `modes` out.")
    .optional(),
  accessibility: z.boolean().optional(),
  workers: z.int().positive().optional(),
  storyTimeoutMs: z.int().positive().optional(),
  stabilizers: stabilizersSchema.optional(),
  buildScript: z.string().min(1).optional(),
  runner: adapter<NonNullable<RefractoConfig["runner"]>>().optional(),
  farm: adapter<NonNullable<RefractoConfig["farm"]>>().optional(),
  machines: z.int().positive().optional(),
  targetMs: z.number().positive().optional(),
  blobs: adapter<NonNullable<RefractoConfig["blobs"]>>().optional(),
  records: adapter<NonNullable<RefractoConfig["records"]>>().optional(),
  storybooks: adapter<NonNullable<RefractoConfig["storybooks"]>>().optional(),
  reporters: z.array(adapter<NonNullable<RefractoConfig["reporters"]>[number]>()).optional()
})

/** Loads the project's `refracto.config` file, if it has one, and fills in the defaults. */
export async function loadConfig(projectDir: string): Promise<ResolvedConfig> {
  const importFile = async (file: string) => {
    const loaded: { default?: z.input<typeof configSchema> } = await import(pathToFileURL(file).href)

    return loaded.default
  }

  const found = await lilconfig("refracto", {
    loaders: { ".js": importFile, ".mjs": importFile, ".ts": importFile, ".mts": importFile },
    searchPlaces: ["refracto.config.ts", "refracto.config.mts", "refracto.config.js", "refracto.config.mjs"],
    stopDir: projectDir
  }).search(projectDir)

  const parsed = configSchema.safeParse(found?.config ?? {})

  if (!parsed.success) {
    throw new Error(`${found?.filepath ?? "The config"} has a problem.\n${z.prettifyError(parsed.error)}`)
  }

  const config = parsed.data
  const choice = process.env.REFRACTO_CAPTURE_ON
  const onGithub = choice === "github"
  const dashboard = choice ? captureAddress(config) : undefined
  const connection = process.env.TF_BUILD && process.env.REFRACTO_AZURE_CAPTURE
  let farm = choice ? await captureFarm(choice, config.farm, projectDir, dashboard) : config.farm

  if (connection) {
    let value: unknown

    try {
      value = JSON.parse(connection)
    } catch {
      throw new Error("Check the Azure capture connection in your pipeline variables.")
    }

    const azure = z
      .object({
        organization: z.string().regex(/^[a-z0-9]{1,20}$/),
        project: z.string().regex(/^[a-z0-9]{1,20}$/),
        key: z.string().regex(/^rfc_[\w-]{43}$/),
        address: z.url({ protocol: /^https$/ })
      })
      .safeParse(value).data

    if (!azure || azure.project !== config.projectId || choice) {
      throw new Error("Use the capture connection for this Refracto project.")
    }

    farm = farmAt(azure)
  }

  // Its machines keep the pictures in the farm, so a review would look for them in the wrong place.
  if (farm && config.blobs) {
    throw new Error(
      `${found?.filepath ?? "The config"} has a problem.\nA farm keeps the pictures itself. Leave out \`blobs\`.`
    )
  }

  const remote = dashboard && captureReader(dashboard, projectDir)
  const local = localFolder(path.join(DATA_DIR, "images"))

  const scratch = {
    ...runsIn(localObjects(path.join(DATA_DIR, "runs"))),
    ...(remote ? remote.baselines : storedBaselines({ read: async () => null }))
  }

  const blobs =
    onGithub && remote
      ? {
          ...local,
          async read(hash: string) {
            return (await local.read(hash)) ?? (await remote.readImage("images/" + hash)) ?? null
          }
        }
      : local

  return {
    ...(config.projectId && { projectId: config.projectId }),
    ...(config.dashboard && { dashboard: config.dashboard }),
    configFile: found && path.relative(projectDir, found.filepath),
    project: config.project ?? (await readPackageFile(projectDir)).name ?? path.basename(projectDir),
    modes: browserModes(config.modes ?? { default: { viewport: { width: 1280, height: 800 } } }, config.browsers),
    accessibility: config.accessibility ?? true,
    workers: config.workers,
    storyTimeoutMs: config.storyTimeoutMs ?? 30_000,
    stabilizers: config.stabilizers ?? {},
    buildScript: config.buildScript,
    runner: config.runner ?? localRunner(),
    farm,
    ...(onGithub && { onGithub }),
    machines: config.machines ?? 200,
    targetMs: config.targetMs ?? 30_000,
    blobs: onGithub ? blobs : (config.blobs ?? farm?.images ?? local),
    records: remote ? scratch : (config.records ?? scratch),
    storybooks: config.storybooks,
    reporters: config.reporters ?? [json(), junit()]
  }
}

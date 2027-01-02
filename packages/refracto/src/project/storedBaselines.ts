import { z } from "zod"
import { changeManifest, manifestSchema, pickPreviousManifests } from "../adapters/manifests.ts"
import { collect } from "../collect.ts"
import type { BaselineChange, BaselineManifest, CaptureEnvironment } from "../contracts/baselines.ts"
import { browserForMode } from "../contracts/browserModes.ts"
import { parseKey } from "../contracts/captureMode.ts"
import type { ObjectStore } from "../contracts/objectStore.ts"
import type { BaselineStore } from "../contracts/recordStore.ts"
import { isOnMain } from "../engine/mainBranch.ts"
import { hashBytes } from "../hash.ts"

const manifests = z.array(manifestSchema)
const prefix = "baselines/"
const main = prefix + "main"
const attempts = 5
export const baselineKey = (branch: string) => (isOnMain({ branch }) ? main : prefix + hashBytes(branch))

async function read(objects: Pick<ObjectStore, "read">, key: string) {
  const saved = await objects.read(key)

  return saved && { version: saved.version, items: manifests.parse(JSON.parse(new TextDecoder().decode(saved.bytes))) }
}

/** A project owns one atomic snapshot per branch. A new branch starts from the approved main snapshot. */
export function storedBaselines(
  objects: Pick<ObjectStore, "read"> & Partial<Pick<ObjectStore, "write">>
): BaselineStore {
  return {
    ...baselineReader(async (branch) => (await baselineSnapshot(objects, branch)).items),
    async updateBaselines({ branch, environment }, changes) {
      if (!objects.write) {
        throw new Error("Review this run in the dashboard to change its baselines.")
      }

      const pending: BaselineChange[] = await collect(changes)

      if (!pending.length) {
        return null
      }

      const groups = Map.groupBy(pending, (change) => browserForMode(parseKey(change.key).mode))

      for (let attempt = 0; attempt < attempts; attempt++) {
        const { key, version, items } = await baselineSnapshot(objects, branch)
        const current = new Map<string, BaselineManifest>(items.map((item) => [item.environment.id, item]))

        for (const [browser, group] of groups) {
          const target = (environment.browsers ?? [environment]).find((item) => item.browser === browser)

          if (!target) {
            throw new Error(`No environment for ${browser}.`)
          }

          const changed = changeManifest(current.get(target.id) ?? null, target, group)

          if (Object.keys(changed.entries).length) {
            current.set(target.id, changed)
          } else {
            current.delete(target.id)
          }
        }

        const bytes = new TextEncoder().encode(JSON.stringify([...current.values()]))

        if (
          await objects.write(key, bytes, {
            contentType: "application/json",
            ...(version === undefined ? { createOnly: true } : { replaces: version })
          })
        ) {
          return null
        }
      }

      throw new Error("Another reviewer is updating these baselines. Try again.")
    }
  }
}

export async function baselineImages(objects: ObjectStore) {
  const images = new Set<string>()

  for (const { key } of await objects.list(prefix, Number.MAX_SAFE_INTEGER)) {
    const saved = await read(objects, key)

    if (!saved) {
      throw new Error("Baselines changed during cleanup. Try again.")
    }

    for (const manifest of saved.items) {
      for (const entry of Object.values(manifest.entries)) {
        if (entry.image) {
          images.add(entry.image)
        }

        if (entry.ignored) {
          images.add(entry.ignored.image)
        }
      }
    }
  }

  if (!images.size) {
    throw new Error("Cannot collect images without approved baselines.")
  }

  return images
}

/** Adding a browser must not invalidate a different browser's approvals. */
async function readBrowserBaselines(
  environment: CaptureEnvironment,
  read: (id: string) => Promise<BaselineManifest | null>
): Promise<BaselineManifest | null> {
  if (!environment.browsers) {
    return read(environment.id)
  }

  const manifests = await Promise.all(environment.browsers.map(({ id }) => read(id)))
  const combined = joinManifests(manifests.filter((item) => item !== null))

  return combined && { ...combined, environment }
}

function joinManifests(manifests: readonly BaselineManifest[]): BaselineManifest | null {
  const [first] = manifests

  return first
    ? {
        environment: first.environment,
        createdAt: manifests.reduce(
          (oldest, { createdAt }) => (createdAt < oldest ? createdAt : oldest),
          first.createdAt
        ),
        entries: Object.assign({}, ...manifests.map(({ entries }) => entries))
      }
    : null
}

export async function baselineSnapshot(objects: Pick<ObjectStore, "read">, branch: string) {
  const key = baselineKey(branch)
  const saved = await read(objects, key)

  return {
    key,
    version: saved?.version,
    items: saved?.items ?? (key === main ? [] : ((await read(objects, main))?.items ?? []))
  }
}

export function baselineReader(load: (branch: string) => Promise<readonly BaselineManifest[]>): BaselineStore {
  return {
    async loadBaselines({ branch, environment }) {
      const items = await load(branch)

      return readBrowserBaselines(environment, async (id) => items.find((item) => item.environment.id === id) ?? null)
    },
    async findPreviousBaselines({ branch, environment }) {
      return pickPreviousManifests(await load(branch), environment)
    },

    async updateBaselines() {
      throw new Error("Review this run in the dashboard to change its baselines.")
    }
  }
}

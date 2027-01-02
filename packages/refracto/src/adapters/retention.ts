import { isEqual } from "es-toolkit"
import type { DeletableObjects, ObjectStore } from "../contracts/objectStore.ts"
import type { PullRequestLink } from "../contracts/runRecord.ts"
import { listPictures } from "../listPictures.ts"
import { RetentionPolicy, type HistoryState } from "../retentionPolicy.ts"
import type { RunPage } from "../runPage.ts"
import { nameFor, RUNS, runIndexes, runsIn, STARTED } from "./objectStorage.ts"
import { PAGES, pagesIn, type PageRef } from "./pageTree.ts"
import type { SavedRun } from "./savedRun.ts"
import { manifestKey } from "./storybookKeys.ts"

const all = Number.MAX_SAFE_INTEGER

type Options = {
  policy: RetentionPolicy
  now: number
  baselines: () => Promise<ReadonlySet<string>>
  pullRequest: (link: PullRequestLink) => Promise<HistoryState>
  /** Recheck the trusted publisher immediately before committing the plan. */
  isIdle: () => Promise<boolean>
  invalidate?: (ids: readonly string[]) => Promise<void>
  hasPreview: (id: string) => Promise<boolean>
  removePreview: (number: number, id: string) => Promise<void>
}

/** Visit each shared page once per set. Only result pages contain image references. */
function references(objects: ObjectStore) {
  const pages = pagesIn(objects)
  const keys = new Set<string>()
  const images = new Set<string>()

  async function visit(ref: PageRef | null | undefined, results = false): Promise<void> {
    if (!ref || keys.has(PAGES + ref.hash)) {
      return
    }

    keys.add(PAGES + ref.hash)

    if (ref.isIndex) {
      for (const child of await pages.read<PageRef[]>(ref.hash)) {
        await visit(child, results)
      }
    } else if (results) {
      const page = await pages.read<RunPage>(ref.hash)

      for (const result of page.results) {
        for (const image of listPictures({ durationMs: 0, ...result })) {
          images.add(image)
        }
      }
    }
  }

  return {
    keys,
    images,
    async add(run: SavedRun) {
      await visit(run.changes, true)
      await visit(run.settled, true)

      if (run.examples) {
        await visit({ hash: run.examples, first: "" }, true)
      }

      await visit(run.lines)
      await visit(run.firstComponents?.pages)
      await visit(run.notCaptured?.pages)
    }
  }
}

/** Run in a quiet maintenance window with no concurrent publishers. Never sweep arbitrary unreferenced bucket objects. */
export async function pruneHistory(objects: DeletableObjects, options: Options) {
  const snapshot = async () =>
    Promise.all([objects.list(RUNS, all), objects.list(STARTED, all), objects.list("baselines/", all)])

  const initial = await snapshot()
  const baselines = await options.baselines()
  const records = runsIn(objects)
  const heads = new Map<string, SavedRun>()
  const versions = new Map<string, string>()

  for (const { key } of initial[0]) {
    const file = await objects.read(key)

    if (!file) {
      return
    }

    const saved: SavedRun = JSON.parse(new TextDecoder().decode(file.bytes))
    const { head } = saved

    if (key !== RUNS + nameFor(head.id)) {
      throw new Error("Run identity mismatch.")
    }

    heads.set(head.id, saved)
    versions.set(head.id, file.version)
  }

  const expired = new Set<string>()
  const retiring = new Set<string>()
  const previews = new Map<string, number>()
  const requests = new Map<string, { link: PullRequestLink; state: HistoryState; runs: number; hasPreview: boolean }>()
  const ids = new Set([...heads.keys(), ...(await records.started.listIds(all))])

  for (const id of [...ids].sort(RetentionPolicy.compareRuns).reverse()) {
    const head = heads.get(id)?.head
    const started = await records.started.load(id)
    const run = started ?? head

    if (!run || (!head && !started?.hasStopped)) {
      continue
    }

    if (
      head &&
      started &&
      (head.pullRequest?.number !== started.pullRequest?.number ||
        head.pullRequest?.url !== started.pullRequest?.url ||
        head.commit !== started.commit)
    ) {
      continue
    }

    const link = run.pullRequest

    if (!link?.number || RetentionPolicy.isOnMain(run)) {
      if (options.policy.historyExpired(run.startedAt, options.now)) {
        expired.add(id)
      }

      continue
    }

    // Projects can change repositories. PR numbers are unique only within one repository.
    const key = link.url.toLowerCase()
    let request = requests.get(key)

    if (!request) {
      request = { link, state: await options.pullRequest(link), runs: 0, hasPreview: false }
      requests.set(key, request)
    } else if (request.link.number !== link.number) {
      throw new Error("Pull request number does not match its URL.")
    }

    const hasPreview = await options.hasPreview(id)

    const decision = options.policy.decide(
      {
        pullRequest: request.state,
        startedAt: run.startedAt,
        runIndex: head && !head.onlyStories ? request.runs++ : null,
        isLatestPreview: hasPreview && !request.hasPreview
      },
      options.now
    )

    request.hasPreview ||= hasPreview

    if (decision.removePreview && (hasPreview || decision.removeRun)) {
      previews.set(id, link.number)
    }

    if (decision.removeRun) {
      expired.add(id)
    } else if (decision.removePictures && head && !heads.get(id)?.picturesExpired) {
      retiring.add(id)
    }
  }

  if (!expired.size && !retiring.size && !previews.size) {
    return
  }

  // History still owns result pages, including decisions, but no longer pins image bytes.
  const keep = references(objects)
  const history = references(objects)
  const archived = references(objects)
  const remove = references(objects)

  if (expired.size || retiring.size) {
    for (const [id, saved] of heads) {
      if (expired.has(id)) {
        await remove.add(saved)
      } else if (saved.picturesExpired) {
        await archived.add(saved)
      } else if (retiring.has(id)) {
        await history.add(saved)
      } else {
        await keep.add(saved)
      }
    }
  }

  if (!isEqual(initial, await snapshot()) || !(await options.isIdle())) {
    return
  }

  for (const { link, state } of requests.values()) {
    if (!isEqual(state, await options.pullRequest(link))) {
      return
    }
  }

  for (const [id, number] of previews) {
    await options.removePreview(number, id)
  }

  // Removing old Storybooks can take minutes. A new run may now share a candidate.
  if ((!expired.size && !retiring.size) || !isEqual(initial, await snapshot()) || !(await options.isIdle())) {
    return
  }

  const unused = [...remove.keys].filter(
    (key) => !keep.keys.has(key) && !history.keys.has(key) && !archived.keys.has(key)
  )

  for (const hash of new Set([...remove.images, ...history.images])) {
    if (/^[a-f0-9]{64}$/.test(hash) && !baselines.has(hash) && !keep.images.has(hash)) {
      unused.push(`images/${hash}.png`, `previews/${hash}.webp`)
    }
  }

  await options.invalidate?.([...expired, ...retiring])

  for (const id of retiring) {
    const saved = heads.get(id)!
    const bytes = new TextEncoder().encode(JSON.stringify({ ...saved, picturesExpired: true }))

    const written = await objects.write(RUNS + nameFor(id), bytes, {
      contentType: "application/json",
      replaces: versions.get(id)!
    })

    if (!written) {
      return
    }
  }

  for (const id of expired) {
    const head = heads.get(id)?.head

    if (head) {
      await objects.delete(runIndexes(head))
    }

    if (id !== "production" && !previews.has(id) && /^[\w-]+$/.test(id)) {
      unused.push(manifestKey(id))
    }

    await objects.delete([RUNS + nameFor(id), STARTED + nameFor(id)])
  }

  await objects.delete(unused)
}

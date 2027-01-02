import { z } from "zod"
import type { RunRecord } from "../contracts/runRecord.ts"
import { takeSlice } from "../slicedRun.ts"

export const runType = "application/x-ndjson"

export const footer = z.strictObject({ count: z.int().nonnegative() })

export class InvalidRun extends Error {}

/** A header, batches of results, then a count. Closing the connection early never publishes a partial run. */
export function runStream(run: RunRecord, slices: AsyncIterable<RunRecord> | Iterable<RunRecord>) {
  const encoder = new TextEncoder()

  async function* lines() {
    yield takeSlice(run, [])
    let count = 0

    for await (const slice of slices) {
      count += slice.results.length
      yield slice
    }

    yield { count }
  }

  const rows = lines()

  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      const next = await rows.next()

      if (next.done) {
        controller.close()
      } else {
        controller.enqueue(encoder.encode(JSON.stringify(next.value) + "\n"))
      }
    },
    async cancel() {
      await rows.return(undefined)
    }
  })
}

async function* lines(body: ReadableStream<Uint8Array>) {
  const reader = body.getReader()
  const decoder = new TextDecoder("utf-8", { fatal: true })
  let pending = ""

  try {
    for (;;) {
      const { done, value } = await reader.read()

      if (done) {
        break
      }

      const parts = (pending + decoder.decode(value, { stream: true })).split("\n")
      pending = parts.pop() ?? ""
      yield* parts
    }

    if (pending + decoder.decode()) {
      throw new InvalidRun()
    }
  } finally {
    await reader.cancel()
  }
}

export async function readRunStream(body: ReadableStream<Uint8Array> | null, validate?: (row: RunRecord) => boolean) {
  if (!body) {
    throw new InvalidRun()
  }

  const rows = lines(body)

  const first = await rows.next()

  if (first.done) {
    throw new InvalidRun()
  }

  const head: RunRecord = JSON.parse(first.value)

  if (validate && !validate(head)) {
    throw new InvalidRun()
  }

  if (head.results.length) {
    throw new InvalidRun()
  }

  async function* slices() {
    let count = 0
    let ended = false

    for await (const line of rows) {
      if (ended) {
        throw new InvalidRun()
      }

      const row: RunRecord = JSON.parse(line)
      const end = footer.safeParse(row)

      if (end.success) {
        if (end.data.count !== count) {
          throw new InvalidRun()
        }

        ended = true
        continue
      }

      if (validate && !validate(row)) {
        throw new InvalidRun()
      }

      if (
        row.id !== head.id ||
        row.branch !== head.branch ||
        row.commit !== head.commit ||
        row.project !== head.project ||
        row.pullRequest?.number !== head.pullRequest?.number
      ) {
        throw new InvalidRun()
      }

      count += row.results.length
      yield row
    }

    if (!ended) {
      throw new InvalidRun()
    }
  }

  return { head, slices: slices() }
}

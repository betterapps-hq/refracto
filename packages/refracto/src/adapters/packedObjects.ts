import type { StoredObject, WriteOptions } from "../contracts/objectStore.ts"

export type { StoredObject, WriteOptions }

/** Write bytes and metadata together so readers can identify gzip even for partial reads. */
export type Packed = { bytes: Uint8Array; metadata?: Record<string, string> }

/** Save the returned metadata alongside the bytes as custom object metadata. */
export async function pack(bytes: Uint8Array, { isImmutable, contentType }: WriteOptions): Promise<Packed> {
  if (!isImmutable || bytes.length < 1024 || !/^(?:image\/svg\+xml|application\/json|text\/)/.test(contentType)) {
    return { bytes }
  }

  const stream = new Blob([new Uint8Array(bytes)]).stream().pipeThrough(new CompressionStream("gzip"))
  const compressed = await new Response(stream).bytes()

  if (compressed.length + 128 >= bytes.length) {
    return { bytes }
  }

  return {
    bytes: compressed,
    metadata: { refracto: "gzip" }
  }
}

/** Restore original bytes before applying a range to a gzip object. */
export async function unpack(
  stored: StoredObject,
  metadata: Record<string, string> | undefined,
  length: number | undefined,
  readWhole: () => Promise<StoredObject | null>
): Promise<StoredObject | null> {
  if (metadata?.refracto !== "gzip") {
    return stored
  }

  if (length !== undefined) {
    const full = await readWhole()

    return full && { ...full, bytes: full.bytes.subarray(0, length) }
  }

  const stream = new Blob([new Uint8Array(stored.bytes)]).stream().pipeThrough(new DecompressionStream("gzip"))

  return { ...stored, bytes: await new Response(stream).bytes() }
}

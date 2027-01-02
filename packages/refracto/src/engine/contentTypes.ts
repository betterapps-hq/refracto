import path from "node:path"

const CONTENT_TYPES = new Map(
  Object.entries({
    ".avif": "image/avif",
    ".css": "text/css; charset=utf-8",
    ".gif": "image/gif",
    ".html": "text/html; charset=utf-8",
    ".ico": "image/x-icon",
    ".jpeg": "image/jpeg",
    ".jpg": "image/jpeg",
    ".js": "text/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".mjs": "text/javascript; charset=utf-8",
    ".mp4": "video/mp4",
    ".otf": "font/otf",
    ".png": "image/png",
    ".svg": "image/svg+xml",
    ".ttf": "font/ttf",
    ".wasm": "application/wasm",
    ".webm": "video/webm",
    ".webp": "image/webp",
    ".woff": "font/woff",
    ".woff2": "font/woff2"
  } satisfies Record<string, string>)
)

const mediaTypes = new Map([...CONTENT_TYPES.values()].map((type) => [type.split(";")[0]!, type]))

/** The upload header is a storage hint. Serve each asset by its path in the manifest. */
export function assetContentType(header: string | null): string {
  return mediaTypes.get(header?.split(";")[0]?.trim().toLowerCase() ?? "") ?? "application/octet-stream"
}

/** Finds the type a browser expects for a file. A path without an extension is a page. */
export function contentTypeOf(pathname: string): string {
  return CONTENT_TYPES.get(path.extname(pathname) || ".html") ?? "application/octet-stream"
}

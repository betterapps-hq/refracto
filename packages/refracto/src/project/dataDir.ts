import { tmpdir } from "node:os"
import path from "node:path"
import { hashBytes } from "../hash.ts"

/** Shared by the steps of one CI job. Local downloads stay outside the checkout. */
export const DATA_DIR =
  process.env.REFRACTO_DATA_DIR || path.join(tmpdir(), "refracto", hashBytes(process.cwd()).slice(0, 16))

export const STORYBOOK_DIR = path.join(DATA_DIR, "storybook")

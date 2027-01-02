import { expect, it } from "vite-plus/test"
import {
  describeCardButton,
  describeCommentCard,
  drawCardButton,
  drawCommentCard,
  parseCardButton,
  parseCommentCard,
  type CardButton,
  type CommentCard
} from "./commentCard.ts"

const parse = (address: string) => parseCommentCard(new URL(address, "https://refracto.example.com"))
const readSample = async (name: string) => Buffer.from(`picture of ${name}`)

const review: CommentCard = {
  state: "review",
  commit: "97b93b9",
  stories: { toReview: 6, total: 1308 },
  hasStorybook: true
}

const passed: CommentCard = { ...review, state: "passed", stories: { toReview: 0, total: 329 } }

/** The words on a card, for a wide comment and for narrower ones. */
async function readWords(card: CommentCard): Promise<string[]> {
  return findWords(await drawCommentCard(card, readSample))
}

function findWords(drawing: string): string[] {
  return [...drawing.matchAll(/<text[^>]*>(.*?)<\/text>/g)].map(([, words]) =>
    words!.replaceAll("</tspan><tspan", "</tspan> | <tspan").replaceAll(/<[^>]+>/g, "")
  )
}

it("reads its own addresses, and nothing else", () => {
  const cards: CommentCard[] = [
    review,
    { ...passed, hasStorybook: false },
    { ...passed, stories: null },
    { state: "capturing", commit: "97b93b9", stories: null, hasStorybook: false }
  ]

  for (const card of cards) {
    expect(parse(describeCommentCard(card))).toEqual(card)
  }

  expect(parse("/comment/cards/97b93b9/other.svg")).toBeNull()
  expect(parse("/comment/cards/97b93b9/constructor.svg")).toBeNull()
  expect(parse("/comment/cards/97b93b9/review-6.svg")).toBeNull()
  expect(parse("/comment/cards/%3Cscript%3E/review-6-308.svg")).toBeNull()
  expect(parse("/comment/cards/97b93b9/review-6-308.svg/..")).toBeNull()
})

it("says how the run is going, with fewer words where there is less space", async () => {
  expect(await readWords(review)).toEqual([
    "6 of 1,308 stories to review",
    "6 stories to review",
    "Commit 97b93b9",
    "6 stories | to review"
  ])
  expect(await readWords({ ...review, stories: { toReview: 1, total: 1 } })).toContain("1 of 1 story to review")
  expect(await readWords(passed)).toContain("Checked 329 stories at 97b93b9")
  expect(await readWords({ ...passed, stories: null })).toContain("Commit 97b93b9")
  expect(await readWords({ ...passed, state: "capturing", stories: null })).toContain("Taking pictures")
  expect(await readWords({ ...passed, state: "stopped", stories: null })).toContain("This run didn’t finish")
})

it("draws the button as an image of its own", () => {
  const button: CardButton = { state: "review", hasStorybook: true }

  expect(parseCardButton(new URL(describeCardButton(button), "https://refracto.example.com"))).toEqual(button)
  expect(parseCardButton(new URL("https://refracto.example.com/comment/cards/passed-button.svg"))).toBeNull()
  expect(findWords(drawCardButton(button))).toEqual(["Open the review", "Review"])
  expect(findWords(drawCardButton({ state: "stopped", hasStorybook: false }))).toEqual(["Open the log", "Log"])
})

it("shows the sample pictures only when nothing needs a review", async () => {
  const sample = Buffer.from("picture of tabs").toString("base64")

  expect(await drawCommentCard(passed, readSample)).toContain(`href="data:image/png;base64,${sample}"`)
  expect(await drawCommentCard({ ...passed, state: "capturing" }, readSample)).not.toContain("<image")
  expect(await drawCommentCard(review, readSample)).not.toContain("<image")
})

it("keeps a 100-story title on one line at 368px unless Storybook also needs space", async () => {
  const body = await drawCommentCard({ ...review, part: "body", stories: { total: 100, toReview: 100 } }, readSample)
  const limits = [...body.matchAll(/max-width: (\d+)px/g)].map(([, width]) => Number(width))
  const wrap = Math.min(...limits)
  expect(wrap).toBeLessThan(368 * 0.8)
  expect(wrap).toBeGreaterThan(368 * 0.54)
})

it("addresses the unlinked margins independently of the button", async () => {
  for (const part of ["top", "body", "bottom", "gap"] as const) {
    const card = { ...review, part }
    expect(parse(describeCommentCard(card))).toEqual(card)
    expect((await readWords(card)).length > 0).toBe(part === "body")
  }

  expect(parse(describeCommentCard(review) + "?part=other")).toBeNull()
})

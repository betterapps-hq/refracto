import type { ReviewComment } from "../contracts/pullRequests.ts"
import {
  BUTTON_GAP,
  BUTTON_HEIGHT,
  BUTTON_SHARE,
  CARD_HEIGHT,
  describeCard,
  describeCardButton,
  describeCommentCard,
  hasButton,
  shareOfCard,
  STORYBOOK_SHARE
} from "./commentCard.ts"

function attribute(value: string) {
  return value.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
}

export function reviewUrl(address: string) {
  const url = new URL(address)

  if (url.protocol !== "https:") {
    throw new Error("Use an HTTPS review URL.")
  }

  return attribute(address)
}

export function imageTag(source: string, label: string, dimensions: string) {
  return `<img src="${reviewUrl(source)}" ${dimensions} alt="${attribute(label)}">`
}

const percent = (share: number) => `${Math.round(share * 100)}%`

/**
 * Neither host can link part of an image. Build the header in three rows so that only the
 * middle row contains links and every action image is exactly the size of its button.
 */
export function drawHeader(
  { dashboardUrl, state, title, commit, stories, link, storybookUrl }: ReviewComment,
  host: "azure" | "github"
): string {
  const hasStorybook = storybookUrl !== null
  const card = { state, commit, stories, hasStorybook }
  const words = `Refracto: ${title}. ${describeCard(card)}.`
  const margin = (CARD_HEIGHT - BUTTON_HEIGHT) / 2

  const show = (source: string, share: number, height: number, label: string) =>
    imageTag(dashboardUrl + source, label, `width="${percent(share)}" height="${height}" align="top"`)

  // GitHub links bare images to themselves. Azure prints the picture tags as text.
  const still = (image: string) => (host === "github" ? `<picture>${image}</picture>` : image)
  const linked = (url: string, image: string) => `<a href="${reviewUrl(url)}">${image}</a>`

  if (!hasButton(state) && !hasStorybook) {
    return linked(link.url, show(describeCommentCard(card), 1, CARD_HEIGHT, `${words} ${link.label}.`))
  }

  const border = (part: "top" | "bottom") => still(show(describeCommentCard({ ...card, part }), 1, margin, ""))

  const gap = (beforeStorybook: boolean) =>
    still(
      show(describeCommentCard({ ...card, hasStorybook: beforeStorybook, part: "gap" }), BUTTON_GAP, BUTTON_HEIGHT, "")
    )

  const main = describeCommentCard({ ...card, part: "body" })
  const share = shareOfCard(hasStorybook)
  const row: string[] = []

  // The dashboard caches artwork for a year. Keep button-sized assets distinct from full-height images.
  const button = (src: string, space: number, label: string) =>
    show(src + "?part=button", space - BUTTON_GAP, BUTTON_HEIGHT, label)

  if (hasButton(state)) {
    row.push(
      still(show(main, share - BUTTON_SHARE, BUTTON_HEIGHT, words)),
      linked(link.url, button(describeCardButton({ state, hasStorybook }), BUTTON_SHARE, link.label)),
      gap(hasStorybook)
    )
  } else {
    row.push(linked(link.url, show(main, share, BUTTON_HEIGHT, `${words} ${link.label}.`)))
  }

  if (storybookUrl) {
    const source = state === "review" ? "/comment/card-storybook-review.svg" : "/comment/card-storybook.svg"
    row.push(linked(storybookUrl, button(source, STORYBOOK_SHARE, "Open Storybook")), gap(false))
  }

  return [border("top"), row.join(""), border("bottom")].join("<br>")
}

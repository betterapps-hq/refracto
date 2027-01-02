import { Buffer } from "node:buffer"
import type { ReviewComment } from "../contracts/pullRequests.ts"
import { plural } from "../plural.ts"

/** Where the dashboard shows the cards at the top of Refracto's comments. */
export const COMMENT_CARDS = "/comment/cards/"

export const CARD_HEIGHT = 104

/** The visible height of each link in a card with buttons. */
export const BUTTON_HEIGHT = 40

/** Space to the right of each button, as a fraction of the header width. */
export const BUTTON_GAP = 0.02

/** How much of the comment's width the button to the Storybook has. */
export const STORYBOOK_SHARE = 0.26

/** How much of it the card's own button has. Includes a gap on its right. */
export const BUTTON_SHARE = 0.2

/** From these widths of the comment on, the card has space for more. */
const WIDE = 756

export type CardState = ReviewComment["state"]

/** Says how a run is going. Images with buttons can follow on its right. */
export interface CommentCard extends Pick<ReviewComment, "commit" | "state" | "stories"> {
  hasStorybook: boolean
  /** The row or spacer to show when the card has separate links. */
  part?: "top" | "body" | "gap" | "bottom"
}

/** The part of a card with a button. It is an image of its own, because an image can only be a link as a whole. */
export interface CardButton extends Pick<CommentCard, "hasStorybook"> {
  state: ButtonState
}

export type ButtonState = keyof typeof BUTTONS

/** The small pictures on the card of a run that needs no review. */
export type CardSample = (typeof SHEETS)[number]["name"]

const TITLES = {
  capturing: ["Taking", "pictures"],
  passed: ["Nothing", "to review"],
  stopped: ["This run", "didn’t finish"]
} as const

/** What a click on the card or its button does. */
export const CARD_ACTIONS: Readonly<Record<CardState, string>> = {
  capturing: "Open the run",
  passed: "Open the run",
  review: "Open the review",
  stopped: "Open the log"
}

/** The buttons of the cards that have one, with a shorter label for where there is less space. */
const BUTTONS = {
  review: { width: 134, short: "Review" },
  stopped: { width: 116, short: "Log" }
} as const

/** The middle one is last, so that it is on top. */
const SHEETS = [
  { name: "card", width: 96, height: 68, x: -66, y: 56, turn: -7 },
  { name: "dropdown", width: 96, height: 72, x: 66, y: 56, turn: 7 },
  { name: "tabs", width: 100, height: 84, x: 0, y: 53, turn: 0 }
] as const

const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI','Noto Sans',Helvetica,Arial,sans-serif"

const LOGO = `<svg width="36" height="36" viewBox="1 1 24 24"><rect x="2" y="2" width="15" height="15" rx="4" fill="url(#blue)" /><rect x="9" y="9" width="15" height="15" rx="4" fill="url(#purple)" /><path d="M9 13a4 4 0 0 1 4-4h4v4a4 4 0 0 1-4 4H9z" fill="#fff" fill-opacity=".92" /></svg>`

// Each slice samples the same full-width gradient, even when Storybook moves the button.
function reviewGradient(start = 0, width = 1) {
  return `<linearGradient id="strong" x1="${-start / width}" x2="${(1 - start) / width}">
    <stop stop-color="#17578f" />
    <stop offset=".38" stop-color="#3c5ba3" />
    <stop offset=".74" stop-color="#62539f" />
    <stop offset="1" stop-color="#794c98" />
  </linearGradient>`
}

const gradients = (end: number) => `
    <linearGradient id="blue" x2="1" y2="1"><stop stop-color="#2899f5" /><stop offset="1" stop-color="#0f6cbd" /></linearGradient>
    <linearGradient id="purple" x2="1" y2="1"><stop stop-color="#8a6fe8" /><stop offset="1" stop-color="#c239b3" /></linearGradient>
    <linearGradient id="soft" x2="${end}"><stop class="start" stop-color="#a9d3f2" stop-opacity=".5" /><stop class="middle" offset=".6" stop-color="#d2ccf8" stop-opacity=".5" /><stop class="end" offset=".92" stop-color="#eca5d1" stop-opacity=".4" /></linearGradient>
    ${reviewGradient()}
    <filter id="lift" x="-20%" y="-20%" width="140%" height="150%"><feDropShadow dy="3" stdDeviation="4" flood-color="#1b2a4a" flood-opacity=".2" /></filter>`

const BADGES = {
  capturing: `<circle r="13" class="ring" /><circle r="8.5" class="track" /><path d="M0-8.5A8.5 8.5 0 0 1 8.5 0" class="spinner" />`,
  passed: `<circle r="13" class="ring" /><circle r="10" class="good" /><path d="m-4.4.3 3 3 5.8-6.2" class="mark" />`,
  review: "",
  stopped: `<circle r="13" class="ring" /><circle r="10" class="bad" /><path d="m-3.4-3.4 6.8 6.8m0-6.8-6.8 6.8" class="mark" />`
}

/** The card's words, which are also what someone hears or reads where the image doesn't load. */
export function nameCard({ state, stories }: Pick<CommentCard, "state" | "stories">): string {
  return state === "review"
    ? `${(stories?.toReview ?? 0).toLocaleString("en-US")} of ${countStories(stories?.total ?? 0)} to review`
    : TITLES[state].join(" ")
}

function caption({ state, commit, stories }: Pick<CommentCard, "commit" | "state" | "stories">, prefix: string) {
  return state === "passed" && stories ? `${prefix}${countStories(stories.total)} at ${commit}` : `Commit ${commit}`
}

export function describeCard(input: Pick<CommentCard, "commit" | "state" | "stories">): string {
  return caption(input, "Checked ")
}

const countStories = (count: number) => plural(count, "story", "stories")

/** The dashboard can draw the card from its address alone. */
export function describeCommentCard({ state, commit, stories, hasStorybook, part }: CommentCard): string {
  const counts = stories ? `-${stories.toReview}-${stories.total}` : ""

  return `${COMMENT_CARDS}${commit}/${state}${counts}${hasStorybook ? "-storybook" : ""}.svg${part ? "?part=" + part : ""}`
}

/** Reads the address again. Returns null when it isn't one. Nobody can add words of their own, because it has none. */
export function parseCommentCard({ pathname, searchParams }: URL): CommentCard | null {
  const [, commit, state, toReview, total, storybook] =
    /^\/comment\/cards\/([\da-f]{7})\/([a-z]+)(?:-(\d{1,6})-(\d{1,6}))?(-storybook)?\.svg$/.exec(pathname) ?? []

  if (commit === undefined || !isState(state)) {
    return null
  }

  const stories = total === undefined ? null : { toReview: Number(toReview), total: Number(total) }

  const part = searchParams.get("part")

  if (part !== null && part !== "body" && part !== "top" && part !== "bottom" && part !== "gap") {
    return null
  }

  return { state, commit, stories, hasStorybook: storybook !== undefined, ...(part && { part }) }
}

function isState(name: string | undefined): name is CardState {
  return name !== undefined && Object.hasOwn(CARD_ACTIONS, name)
}

/** The other cards have none, so all of them is one link. */
export function hasButton(state: CardState): state is ButtonState {
  return Object.hasOwn(BUTTONS, state)
}

export function describeCardButton({ state, hasStorybook }: CardButton): string {
  return `${COMMENT_CARDS}${state}-button${hasStorybook ? "-storybook" : ""}.svg`
}

export function parseCardButton({ pathname }: URL): CardButton | null {
  const [, state, storybook] = /^\/comment\/cards\/([a-z]+)-button(-storybook)?\.svg$/.exec(pathname) ?? []

  return isState(state) && hasButton(state) ? { state, hasStorybook: storybook !== undefined } : null
}

/**
 * Draws the card in the size that its image has, so that its words keep their size and only the space between them
 * changes. A narrow one drops what doesn't fit. `readSample` returns one of the small pictures as a PNG.
 */
export async function drawCommentCard(
  card: CommentCard,
  readSample: (name: CardSample) => Promise<Uint8Array>
): Promise<string> {
  const { state, hasStorybook, part } = card
  const isReview = state === "review"
  const [first, second] = isReview ? [countStories(card.stories?.toReview ?? 0), "to review"] : TITLES[state]
  const left = isReview ? 80 : 74

  const words = `
  <g class="logo" transform="translate(24 34)">
    ${isReview ? '<rect x="-2" y="-2" width="40" height="40" rx="9" fill="#fff" />' : ""}${LOGO}
    <g class="${hasButton(state) ? "" : "compact"}" transform="translate(32 27) scale(.72)">${BADGES[state]}</g>
  </g>
  <text x="${left}" y="48" class="title wide">${nameCard(card)}</text>
  <text x="${left}" y="48" class="title medium">${first} ${second}</text>
  <text x="${left}" y="70" class="detail">${caption(card, '<tspan class="prefix">Checked </tspan>')}</text>
  <text class="title narrow"><tspan x="64" y="48">${first}</tspan><tspan x="64" y="68">${second}</tspan></text>`

  const share = shareOfCard(hasStorybook) - (hasButton(state) ? BUTTON_SHARE : 0)
  const inset = (CARD_HEIGHT - BUTTON_HEIGHT) / 2

  if (part === "gap") {
    const start = shareOfCard(hasStorybook) - BUTTON_GAP

    return `<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%">
      ${buttonBackground(isReview, start, BUTTON_GAP)}
    </svg>`
  }

  // Each image clips the same artwork to its row. The center row also stops at the first action.
  const offsets = { top: 0, body: -inset, bottom: inset - CARD_HEIGHT }
  const y = part ? offsets[part] : 0
  const width = part === "body" ? share : 1
  const fan = hasButton(state) ? "" : await drawFan(state, readSample, part ? share : 1)
  const content = part === "top" || part === "bottom" ? fan : fan + words

  return `<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%">
  <style>${styleCard(card, width)}</style>
  <defs>${gradients(part ? share : 1)}
    <radialGradient id="light" cx=".12" cy="0" r=".4"><stop stop-color="#fff" stop-opacity="${isReview ? ".14" : ".75"}" /><stop offset="1" stop-color="#fff" stop-opacity="0" /></radialGradient>
  </defs>
  <svg y="${y}" width="${100 / width}%" height="${CARD_HEIGHT}">
    ${isReview ? "" : '<rect x=".5" y=".5" height="103" rx="12" class="base" />'}
    <rect x=".5" y=".5" height="103" rx="12" class="surface" />
    <rect x=".5" y=".5" height="103" rx="12" class="light" />
    ${content}
  </svg>
</svg>`
}

function buttonBackground(review: boolean, start: number, width: number) {
  if (review) {
    return `<defs>${reviewGradient(start, width)}</defs><rect width="100%" height="100%" fill="url(#strong)"/>`
  }

  return '<style>@media (prefers-color-scheme:dark) { .back { fill:#3d132d } }</style><rect class="back" width="100%" height="100%" fill="#f7dbed"/>'
}

/** The SVG fills its link, including at the narrowest breakpoint. */
export function drawCardButton({ state, hasStorybook }: CardButton): string {
  const { width, short } = BUTTONS[state]

  return `<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%">
    <style>
      text { font: 600 14px ${FONT}; fill: #0f5ea8 }
      .short { display:none }
      @media (max-width:${width - 1}px) { .full { display:none } .short { display:block } }
      @media (max-width:79px) { text { font-size:12px } }
      @media (max-width:55px) { text { font-size:10px } }
    </style>
    ${buttonBackground(state === "review", shareOfCard(hasStorybook) - BUTTON_SHARE, BUTTON_SHARE - BUTTON_GAP)}
    <rect width="100%" height="100%" rx="6" fill="white"/>
    <text x="50%" y="25" text-anchor="middle" class="full">${CARD_ACTIONS[state]}</text>
    <text x="50%" y="25" text-anchor="middle" class="short">${short}</text>
  </svg>`
}

/** The fraction of the header to the left of the Storybook action. */
export function shareOfCard(hasStorybook: boolean): number {
  return hasStorybook ? 1 - STORYBOOK_SHARE : 1
}

function styleCard({ state, stories }: CommentCard, share: number): string {
  const isReview = state === "review"
  // The title image knows its own width. Wrap only when the short title no longer fits beside the logo.
  const short = isReview ? `${countStories(stories?.toReview ?? 0)} to review` : TITLES[state].join(" ")
  const narrow = hasButton(state) ? 96 + 8 * short.length : 204
  const fullCaption = stories && stories.total >= 1000 ? 294 : 268
  const compact = Math.ceil(540 * share)
  const wide = Math.ceil(WIDE * share)

  return `
    text { font-family: ${FONT} }
    .base, .surface, .light { width: calc(100% - 1px) }
    .base { fill: #fff }
    .surface { fill: url(#${isReview ? "strong" : "soft"}); stroke: ${isReview ? "none" : "#00000014"} }
    .light { fill: url(#light) }
    .title { font-size: 20px; font-weight: 600; fill: ${isReview ? "#fff" : "#1f2328"} }
    .detail { font-size: 13px; fill: ${isReview ? "#ffffffd9" : "#424242"} }
    .ring { fill: #fff }
    .good { fill: #0e700e }
    .bad { fill: #b10e1c }
    .mark { fill: none; stroke: #fff; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round }
    .track { fill: none; stroke: #0f6cbd33; stroke-width: 3 }
    .spinner { fill: none; stroke: #0f6cbd; stroke-width: 3; stroke-linecap: round; animation: spin 1.1s linear infinite }
    .blank { fill: #dfe3ec; animation: fade 1.8s ease-in-out infinite alternate }
    .medium, .narrow, .compact { display: none }
    @keyframes spin { to { transform: rotate(360deg) } }
    @keyframes fade { to { opacity: .55 } }
    @media (max-width: ${wide - 1}px) {
      .title { font-size: 16px }
      .detail { font-size: 12px }
      .wide, .side { display: none }
      .medium { display: block }
      .fan { transform: translate(-70px, 0) }
    }
    @media (max-width: ${compact - 1}px) {
      .fan { display: none }
      .compact { display: block }
    }
    @media (max-width: ${fullCaption - 1}px) {
      .prefix { display: none }
      .detail { font-size: 11px }
      .title { font-size: 15px }
      .logo { transform: translate(16px, 34px) }
      .title.medium, .detail { transform: translateX(-10px) }
    }
    @media (max-width: ${narrow - 1}px) {
      .title { font-size: 15px }
      .medium, .detail { display: none }
      .narrow { display: block }
      .logo { transform: translate(16px, 34px) }
    }
    @media (prefers-color-scheme: dark) {
      .base { fill: #1f1f1f }
      .light { opacity: .12 }
      ${isReview ? "" : ".surface { stroke: #ffffff1f } .title { fill: #fff } .detail { fill: #d6d6d6 }"}
      .start { stop-color: #004377 }
      .middle { stop-color: #3f3682 }
      .end { stop-color: #6b0043 }
      .ring { fill: #292929 }
      .good { fill: #54b054 }
      .bad { fill: #dc626d }
      .mark { stroke: #1f1f1f }
      .track { stroke: #479ef533 }
      .spinner { stroke: #479ef5 }
    }
    @media (prefers-reduced-motion: reduce) { .spinner, .blank { animation: none } }
  `
}

/** Pictures as on the dashboard's page of a run without changes. They are empty while the real ones are being taken. */
async function drawFan(
  state: "capturing" | "passed",
  readSample: (name: CardSample) => Promise<Uint8Array>,
  share: number
): Promise<string> {
  const sheets = await Promise.all(
    SHEETS.map(async ({ name, width, height, x, y, turn }) => {
      const size = `width="${width}" height="${height}"`

      const content =
        state === "passed"
          ? `<image ${size} clip-path="url(#${name})" href="data:image/png;base64,${Buffer.from(await readSample(name)).toString("base64")}" />`
          : drawBlank(width, height)

      return `<g class="${x === 0 ? "" : "side"}" transform="translate(${x} ${y}) rotate(${turn}) translate(${-width / 2} ${-height / 2})" filter="url(#lift)">
        <clipPath id="${name}"><rect ${size} rx="5" /></clipPath>
        <rect ${size} rx="5" fill="#fff" />${content}
      </g>`
    })
  )

  return `<svg x="${share * 100}%" overflow="visible"><g class="fan" transform="translate(-132 0)">
      ${sheets.join("\n      ")}
      <g transform="translate(0 86)">${BADGES[state]}</g>
    </g></svg>`
}

function drawBlank(width: number, height: number): string {
  return `<g class="blank"><rect x="8" y="9" width="${width / 2}" height="7" rx="3.5" /><rect x="8" y="23" width="${width - 16}" height="${height - 46}" rx="4" /><rect x="8" y="${height - 16}" width="${width / 3}" height="7" rx="3.5" /></g>`
}

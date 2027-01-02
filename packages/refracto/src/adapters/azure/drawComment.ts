import type { CommentStory, PicturedStory, ReviewComment } from "../../contracts/pullRequests.ts"
import { drawHeader, imageTag, reviewUrl } from "../commentHeader.ts"

// A contributor can put mentions, links, HTML and line breaks in a story's name.
function plain(value: string) {
  return value.replaceAll(/[\r\n]/g, " ").replaceAll(/[^\p{L}\p{N} %.,-]/gu, (char) => "&#" + char.codePointAt(0) + ";")
}

function storyLink(story: CommentStory) {
  return `<a href="${reviewUrl(story.url)}"><b>${plain(story.name)}</b></a>`
}

function results(story: CommentStory, dashboard: string) {
  const badges = story.tags.map(({ name, label }) =>
    imageTag(`${dashboard}/comment/${encodeURIComponent(name)}.svg`, label, 'height="20" style="vertical-align:middle"')
  )

  const difference = story.difference ? plain(story.difference) + " &nbsp; " : ""

  return difference + badges.join(" ")
}

function comparison(story: PicturedStory, dashboard: string) {
  const preview = (src: string, label: string) =>
    `<td align="center" style="width:50%"><a href="${reviewUrl(story.url)}">${imageTag(src, label, 'width="520"')}</a></td>`

  return [
    '<table style="width:100%"><tr>',
    `<th style="text-align:left"><span style="float:right">Before</span>${plain(story.component)} / ${storyLink(story)}</th>`,
    `<th style="text-align:right"><span style="float:left">After</span>${results(story, dashboard)}</th>`,
    "</tr><tr>",
    story.before ? preview(story.before, "Before") : '<td style="width:50%">No baseline</td>',
    preview(story.after, "After"),
    "</tr></table>"
  ].join("")
}

/** Keep stories without a preview in a compact list, including failures and removals. */
export function drawComment(comment: ReviewComment) {
  const { dashboardUrl, pictured, listed, more, note, link, state } = comment
  const sections = [drawHeader(comment, "azure")]

  sections.push(...pictured.map((story) => comparison(story, dashboardUrl)))

  if (listed.length) {
    sections.push(
      [
        '<table style="width:100%"><tr><th style="width:75%">Story</th><th style="text-align:right">Result</th></tr>',
        ...listed.map(
          (story) =>
            `<tr><td>${plain(story.component)} / ${storyLink(story)}</td><td style="text-align:right">${results(story, dashboardUrl)}</td></tr>`
        ),
        "</table>"
      ].join("\n")
    )
  }

  const summary = state === "passed" ? "Review complete" : "Refracto screenshots"
  sections.push(
    [
      `<b>${summary}</b>`,
      ...(note ? [plain(note)] : []),
      ...(more ? [`<a href="${reviewUrl(more.url)}">${more.count} more</a>`] : []),
      ...(state === "passed" ? [`<a href="${reviewUrl(link.url)}">${plain(link.label)}</a>`] : [])
    ].join(" &nbsp; ")
  )

  return sections.join("\n\n")
}

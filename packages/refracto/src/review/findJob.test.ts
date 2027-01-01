import { expect, it } from "vite-plus/test"
import { findCheck, hasJobFor, listJobIds } from "./findJob.ts"
import { writeWorkflow, joinLines } from "./writeWorkflow.ts"

const options = {
  folder: "packages/shop",
  mainBranch: "main",
  dashboardUrl: "https://refracto.example.com/projects/shop",
  captureOn: "github",
  existing: null
}

it("finds the job in the file that Refracto writes, also next to another project's", () => {
  const first = joinLines(writeWorkflow(options))

  const both = joinLines(
    writeWorkflow({
      ...options,
      folder: "apps/admin",
      dashboardUrl: "https://refracto.example.com/projects/admin",
      existing: first
    })
  )

  expect(findCheck(first, "/projects/shop")).toBe("shop / Result")
  expect(findCheck(both, "/projects/shop")).toBe("shop / Result")
  expect(findCheck(both, "/projects/admin")).toBe("admin / Result")
  expect(findCheck(both, "/projects/other")).toBeNull()
  // The end of another project's address isn't enough.
  expect(findCheck(both, "/projects/min")).toBeNull()
  expect(listJobIds(both)).toEqual(["shop", "admin"])
})

it("takes the name that someone gave the job", () => {
  const file = [
    "name: Pictures",
    "on:",
    "  pull_request:",
    "jobs:",
    "    # Checks the code first.",
    "    lint:",
    "        name: Lint",
    "        steps:",
    "            - name: Install",
    "",
    '    "shop":',
    "        name: 'The shop''s pictures' # As the team calls it.",
    "        with:",
    "            name: something-else",
    '            dashboard: "https://refracto.example.com/projects/shop/" # The dashboard.',
    "permissions:",
    "    dashboard: https://refracto.example.com/projects/late"
  ].join("\r\n")

  expect(listJobIds(file)).toEqual(["lint", "shop"])
  expect(findCheck(file, "/projects/shop")).toBe("The shop's pictures / Result")
  expect(findCheck(file, "/projects/late")).toBeNull()
})

it("finds nothing in a file without jobs", () => {
  expect(findCheck("", "/projects/shop")).toBeNull()
  expect(listJobIds("name: Empty")).toEqual([])
})

it("uses the caller's check for a Refracto step and ignores other steps' folders", () => {
  const file =
    joinLines(writeWorkflow({ ...options, captureOn: null })) +
    `      - uses: another/action@v1
        with:
          folder: apps/admin
`

  expect(findCheck(file, "/projects/shop")).toBe("Refracto review (shop)")
  expect(hasJobFor(file, "packages/shop")).toBe(true)
  expect(hasJobFor(file, "apps/admin")).toBe(false)
  expect(hasJobFor(file, "")).toBe(false)
})

it("matches config-based captures by folder and respects an explicit project override", () => {
  const root = joinLines(writeWorkflow({ ...options, projectFromConfig: true, folder: "", captureOn: null }))
  const both = joinLines(writeWorkflow({ ...options, projectFromConfig: true, existing: root }))

  expect(findCheck(both, "/projects/root", "")).toBe("Refracto review")
  expect(findCheck(both, "/projects/shop", "packages/shop")).toBe("shop / Result")
  expect(findCheck(both, "/projects/forms", "packages/forms")).toBeNull()
  expect(findCheck(joinLines(writeWorkflow(options)), "/projects/forms", "packages/shop")).toBeNull()
})

import { parse, stringify } from "yaml"
import { z } from "zod"

const input = z.object({ description: z.string(), default: z.union([z.string(), z.boolean()]) })
const environment = z.record(z.string(), z.union([z.string(), z.number()]))

const step = z.looseObject({
  uses: z.string().optional(),
  id: z.string().optional(),
  run: z.string().optional(),
  env: environment.optional()
})

const review = z.object({
  on: z.object({ workflow_call: z.object({ inputs: z.record(z.string(), input) }) }),
  jobs: z.object({ capture: z.object({ env: environment, steps: z.array(step) }) })
})

/** The Action runs the same capture job in the caller's checkout. Only the reusable workflow can start a matrix. */
export function createAction(source: string): string {
  const { on, jobs } = review.parse(parse(source))
  const { env, steps } = jobs.capture

  const capture = steps
    .filter(({ uses }) => !uses?.startsWith("actions/checkout@"))
    .map((item) => {
      if (item.id === "parts") {
        return {
          name: "Run all stories in this job",
          id: item.id,
          shell: "bash",
          run: `echo 'parts=["1/1"]' >> "$GITHUB_OUTPUT"`
        }
      }

      // Composite actions have no job environment and require an explicit shell for every command.
      return item.run ? { shell: "bash", ...item, env: { ...env, ...item.env } } : item
    })

  return stringify(
    {
      name: "Refracto Visual Testing",
      author: "Better Apps",
      description: "Compare Storybook screenshots with approved baselines and review changes in pull requests.",
      branding: { icon: "camera", color: "blue" },
      inputs: Object.fromEntries(
        Object.entries(on.workflow_call.inputs).filter(([key]) => key !== "scale" && key !== "max-parallel")
      ),
      runs: { using: "composite", steps: capture }
    },
    { aliasDuplicateObjects: false, lineWidth: 0 }
  )
}

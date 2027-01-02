import * as SDK from "azure-devops-extension-sdk"
import { azureApi, planSetup } from "./setup.mjs"

const form = document.querySelector("form")
const input = document.querySelector("#connection")
const preview = document.querySelector("#preview")
const apply = document.querySelector("#apply")
const status = document.querySelector('[role="status"]')

await SDK.init()

await SDK.ready()

const organization = SDK.getHost().name
const project = SDK.getWebContext().project
const api = azureApi(organization, SDK.getAccessToken)

preview.disabled = false

form.onsubmit = async (event) => {
  event.preventDefault()
  preview.disabled = true
  input.disabled = true
  apply.onclick = null
  apply.hidden = true
  status.textContent = "Checking the pipeline and current policies…"

  try {
    const settings = JSON.parse(input.value)
    const plan = await planSetup({ organization, project }, settings, api)

    if (!plan.changes.length) {
      status.textContent = "Refracto is already configured. Open a pull request to test the connection."
      form.reset()

      return
    }

    status.textContent = [
      "Repository  " + plan.repository,
      "Branch  " + plan.targetBranch,
      "Pipeline  " + plan.pipeline,
      "Receiver  " + plan.url,
      "Trusted publisher  " + plan.publisherId,
      "",
      "Refracto will add",
      ...plan.changes.map((change) => "– " + change.name),
      "",
      "Required policies block merges until capture and visual review pass."
    ].join("\n")
    apply.hidden = false
    apply.onclick = async () => {
      apply.hidden = true
      preview.disabled = true
      input.disabled = true

      try {
        const remaining = await planSetup({ organization, project }, settings, api)

        for (const item of remaining.changes) {
          if (!plan.changes.some((change) => JSON.stringify(change) === JSON.stringify(item))) {
            throw new Error("The plan changed. Review it again.")
          }

          status.textContent = "Adding " + item.name + "…"
          await api(item.path, item.body)
        }

        status.textContent =
          "Visual review is required on " + plan.targetBranch + ". Open a test pull request to verify it."
        form.reset()
      } catch (error) {
        status.textContent = error.message + " Review changes again to see what remains."
      } finally {
        apply.onclick = null
        preview.disabled = false
        input.disabled = false
      }
    }
  } catch (error) {
    status.textContent =
      error instanceof SyntaxError || error instanceof TypeError
        ? "Paste the complete connection settings for this project."
        : error.message
  } finally {
    input.disabled = false
    preview.disabled = false
  }
}

input.oninput = () => {
  apply.hidden = true
  apply.onclick = null
  status.textContent = ""
}

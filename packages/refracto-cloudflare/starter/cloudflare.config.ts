import { bindings, defineConfig } from "cf/config"

// Change these names and addresses before deploying. Use a different site for untrusted Storybook code.
const dashboard = "review.example.com"
const storybooks = "review.team.workers.dev"

export default defineConfig({
  worker: {
    name: "review",
    entrypoint: "node_modules/@better-apps/refracto-cloudflare/dist/worker.mjs",
    compatibilityDate: "2026-12-25",
    compatibilityFlags: ["nodejs_compat"],
    domains: [dashboard],
    workersDev: true,
    previewUrls: false,
    placement: { region: "aws:us-east-1" },
    assets: { notFoundHandling: "single-page-application", runWorkerFirst: true },
    env: {
      BUCKET: bindings.r2({ name: "review" }),
      ASSETS: bindings.assets(),
      ADDRESS: bindings.text(`https://${dashboard}`),
      STORYBOOK_ADDRESS: bindings.text(`https://${storybooks}`),
      ORGANIZATION: bindings.text("acme"),
      PROJECT_ID: bindings.text("shop"),
      PROJECT: bindings.text("Shop"),
      REPOSITORY: bindings.text("acme/shop"),
      REPOSITORY_ID: bindings.text("123456789"),
      FOLDER: bindings.text("."),
      // Uncomment this binding to offer a farm alongside GitHub Actions.
      // FARM_ADDRESS: bindings.text("https://farm.team.workers.dev"),
      ...(process.env.REFRACTO_OPEN_PR_PREVIEWS && {
        REFRACTO_OPEN_PR_PREVIEWS: bindings.text(process.env.REFRACTO_OPEN_PR_PREVIEWS)
      }),
      GITHUB_CLIENT_ID: bindings.secret(),
      GITHUB_CLIENT_SECRET: bindings.secret(),
      SIGN_IN_SECRET: bindings.secret()
    }
  }
})

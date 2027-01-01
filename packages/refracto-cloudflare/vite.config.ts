import { defineConfig } from "vite-plus"

export default defineConfig({
  pack: {
    entry: {
      worker: "src/worker.ts",
      farm: "src/farm/farmWorker.ts",
      r2: "src/r2.ts",
      r2Binding: "src/r2Binding.ts",
      storybooksIn: "src/storybooksIn.ts"
    },
    platform: "node",
    deps: {
      alwaysBundle: [/^@better-apps\/refracto\//],
      neverBundle: ["cloudflare:workers"]
    },
    dts: false
  }
})

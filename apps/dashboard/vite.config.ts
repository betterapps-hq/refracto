import { cloudflare } from "@cloudflare/vite-plugin"
import { defineConfig } from "vite-plus"

export default defineConfig({
  // The built review app.
  publicDir: "../../packages/refracto/dist/web",
  plugins: [cloudflare()]
})

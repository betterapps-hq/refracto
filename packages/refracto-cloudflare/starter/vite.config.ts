import { cloudflare } from "@cloudflare/vite-plugin"

export default {
  publicDir: "node_modules/@better-apps/refracto-cloudflare/dist/web",
  plugins: [cloudflare()]
}

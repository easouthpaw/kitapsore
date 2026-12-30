import { defineConfig } from "vite";
import { VitePWA } from "vite-plugin-pwa";
export default defineConfig({
  server: {
    fs: {
      deny: [
        "**/.env*",
        "**/.private/**",
        "**/references/**",
        "**/*.log",
        "**/.git/**",
        "**/*.{crt,pem}",
      ],
    },
  },
  plugins: [
    VitePWA({
      registerType: "autoUpdate",
      manifest: {
        name: "KitapSöre",
        short_name: "KitapSöre",
        theme_color: "#ffffff",
        start_url: "/",
        display: "standalone",
        icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml" }],
      },
      workbox: { globPatterns: ["**/*.{html,js,css,webp,woff,ttf,svg}"] },
    }),
  ],
});

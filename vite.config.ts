import { defineConfig, loadEnv } from "vite";
import { VitePWA } from "vite-plugin-pwa";
// Only the local development server can opt in to a running demo project.
async function localAuth(mode: string, command: string, preview?: boolean) {
  if (command !== "serve" || preview) return {};
  const project =
    mode === "integration" ? "demo-kitapsore-ci" : "demo-kitapsore";
  const demo = {
    "import.meta.env.VITE_FIREBASE_PROJECT_ID": JSON.stringify(project),
    "import.meta.env.VITE_FIREBASE_API_KEY": JSON.stringify(
      "demo-not-a-real-key",
    ),
    "import.meta.env.VITE_FIREBASE_AUTH_DOMAIN": JSON.stringify(
      project + ".firebaseapp.com",
    ),
    "import.meta.env.VITE_FIREBASE_APP_ID": JSON.stringify("demo-app"),
  };
  if (mode === "emulator" || mode === "integration") return demo;
  if (
    mode !== "development" ||
    Object.values(loadEnv(mode, process.cwd(), "VITE_FIREBASE_")).some(Boolean)
  )
    return {};
  try {
    const [auth, store] = await Promise.all(
      [9099, 8080].map((port) =>
        fetch("http://127.0.0.1:" + port + "/", {
          signal: AbortSignal.timeout(1200),
          redirect: "error",
        }),
      ),
    );
    if (!(await auth.json()).authEmulator?.ready || !store.ok) return {};
    return demo;
  } catch {
    return {};
  }
}
export default defineConfig(async ({ mode, command, isPreview }) => ({
  // Concurrent guest and emulator servers must not invalidate each other’s dependencies.
  cacheDir:
    mode === "emulator"
      ? "node_modules/.vite-emulator"
      : mode === "development"
        ? "node_modules/.vite-dev"
        : undefined,
  define: await localAuth(mode, command, isPreview),
  server: {
    fs: {
      deny: [
        "**/.env*",
        "**/.private/**",
        "**/firebase-export-*/**",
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
      workbox: {
        globPatterns: [
          "**/*.{html,js,css,png,webp,woff2,woff,ttf,svg}",
          "KitapSore-sample.zip",
        ],
      },
    }),
  ],
}));

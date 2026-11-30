import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { resolve } from "node:path";
import { defineConfig, externalizeDepsPlugin } from "electron-vite";
import { loadEnv } from "vite";

// electron-vite: one config drives the three builds (main, preload, renderer).
// All three target Electron's bundled Node/Chromium, so ESM + top-level await
// are safe everywhere electron-vite bundles.

// Applied to production builds only: the dev server needs inline scripts and
// eval for hot reload. Remote https/wss stays open in connect/img/media because
// the TIDAL SDK talks to several TIDAL hosts (API, licence, CDN) that change
// without notice; everything that can execute code is restricted to the app.
const PRODUCTION_CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "media-src 'self' blob: https:",
  "font-src 'self' data:",
  "connect-src 'self' https: wss: blob:",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join("; ");

const contentSecurityPolicyPlugin = {
  name: "waves-content-security-policy",
  apply: "build" as const,
  transformIndexHtml: (html: string) =>
    html.replace(
      "<head>",
      `<head>\n    <meta http-equiv="Content-Security-Policy" content="${PRODUCTION_CONTENT_SECURITY_POLICY}" />`,
    ),
};

// Google requires the "client secret" of the desktop OAuth client even with
// PKCE, while documenting that a desktop client's secret is not confidential.
// It is still kept out of the public repo (and of secret scanners): the build
// takes it from WAVES_GOOGLE_CLIENT_SECRET in the untracked .env (or the shell)
// and compiles it into the main process. WAVES_GOOGLE_CLIENT_ID is taken the
// same way so a fork can build with its own client (empty = Waves' client in
// googleAuth.ts). The shell wins over .env.
function googleClientDefinitions(mode: string): Record<string, string> {
  const environment = loadEnv(mode, __dirname, "WAVES_GOOGLE_");
  return {
    __WAVES_GOOGLE_CLIENT_ID__: JSON.stringify(environment.WAVES_GOOGLE_CLIENT_ID?.trim() ?? ""),
    __WAVES_GOOGLE_CLIENT_SECRET__: JSON.stringify(environment.WAVES_GOOGLE_CLIENT_SECRET?.trim() ?? ""),
  };
}

export default defineConfig(({ mode }) => ({
  main: {
    build: {
      rollupOptions: {
        input: resolve(__dirname, "electron/main/index.ts"),
      },
    },
    define: googleClientDefinitions(mode),
    plugins: [externalizeDepsPlugin()],
    resolve: {
      alias: {
        "@": resolve(__dirname, "src"),
      },
    },
  },
  preload: {
    build: {
      rollupOptions: {
        input: resolve(__dirname, "electron/preload/contextBridge.ts"),
      },
    },
    plugins: [externalizeDepsPlugin()],
  },
  renderer: {
    root: ".",
    plugins: [react(), tailwindcss(), contentSecurityPolicyPlugin],
    build: {
      rollupOptions: {
        input: resolve(__dirname, "index.html"),
      },
    },
    resolve: {
      alias: {
        "@": resolve(__dirname, "src"),
      },
    },
  },
}));

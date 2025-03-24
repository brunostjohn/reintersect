import { sveltekit } from "@sveltejs/kit/vite";
import { defineConfig } from "vite";
import { sentrySvelteKit } from "@sentry/sveltekit";
import { execSync } from "child_process";

const commitHash =
  process.env.CF_PAGES === "1" ? execSync("git rev-parse --short HEAD").toString() : "";

export default defineConfig({
  plugins: [
    sentrySvelteKit({
      sourceMapsUploadOptions: {
        project: "dashboard",
        telemetry: false,
        release: { name: commitHash, inject: true },
      },
    }),
    sveltekit(),
  ],
  optimizeDeps: {
    include: ["@reintersect/ui"],
  },
  define: {
    "import.meta.env.VITE_APP_VERSION": JSON.stringify(commitHash),
  },
});

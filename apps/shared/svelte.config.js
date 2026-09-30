import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import adapterVercel from "@sveltejs/adapter-vercel";
import { vitePreprocess } from "@sveltejs/vite-plugin-svelte";

const APP_TEMPLATE = readFileSync(new URL("./src/app.html", import.meta.url), "utf8");

const appTemplateScriptHashes = [...APP_TEMPLATE.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(
  ([, script]) => `sha256-${createHash("sha256").update(script).digest("base64")}`,
);

const deploymentEnvironment = process.env.APP_DEPLOYMENT_ENV ?? "";

/** @param {string} stage */
const deployedBackendOrigin = (stage) => {
  if (stage === "production") return "https://api.reintersect.com";
  return `https://${stage}.api-internal.corp.reintersect.com`;
};

const backendOrigins =
  deploymentEnvironment === "" ? [] : [deployedBackendOrigin(deploymentEnvironment)];

/** @type {import('@sveltejs/kit').Config} */
const config = {
  preprocess: vitePreprocess(),

  compilerOptions: {
    sourcemap: true,
  },

  kit: {
    adapter: adapterVercel({
      regions: ["iad1"],
      runtime: "nodejs24.x",
    }),

    csp: {
      mode: "hash",
      directives: {
        "default-src": ["self"],
        "script-src": ["self", ...appTemplateScriptHashes],
        "style-src": ["self", "unsafe-inline"],
        "img-src": ["self", "data:", "blob:", "https:"],
        "font-src": ["self", "data:"],
        "connect-src": ["self", ...backendOrigins],
        "object-src": ["none"],
        "base-uri": ["self"],
        "form-action": ["self"],
        "frame-ancestors": ["none"],
      },
    },

    typescript: {
      config: (typescriptConfig) => {
        typescriptConfig.extends = [
          "../../../tsconfig.json",
          "@reintersect/typescript-config/base.json",
        ];
        typescriptConfig.compilerOptions.types = [];
        typescriptConfig.exclude = [
          ...typescriptConfig.exclude,
          "../node_modules",
          "../dist",
          "../.turbo",
          "../build",
          "../vite.config.ts",
        ];
      },
    },
  },
};

export default config;

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import adapterVercel from "@sveltejs/adapter-vercel";
import { vitePreprocess } from "@sveltejs/vite-plugin-svelte";
import { resolveApolloOrigin } from "#apollo-origin";

const APP_TEMPLATE = readFileSync(new URL("./src/app.html", import.meta.url), "utf8");

const appTemplateScriptHashes = [...APP_TEMPLATE.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(
  ([, script]) => `sha256-${createHash("sha256").update(script).digest("base64")}`,
);

const SVELTE_EVENT_REPLAY_HASH = `sha256-${createHash("sha256").update("this.__e=event").digest("base64")}`;

const deploymentEnvironment = process.env.APP_DEPLOYMENT_ENV ?? "";

/** @param {string} stage */
const deployedBackendOrigin = (stage) => {
  if (stage === "production") return "https://api.reintersect.com";
  return `https://${stage}.api-internal.corp.reintersect.com`;
};

const backendOrigins =
  deploymentEnvironment === "" ? [] : [deployedBackendOrigin(deploymentEnvironment)];

const R2_PRESIGNED_ORIGIN = "https://*.r2.cloudflarestorage.com";

const assetOrigins = [
  resolveApolloOrigin({ apolloOrigin: process.env.APOLLO_ORIGIN, deploymentEnvironment }),
  R2_PRESIGNED_ORIGIN,
];

const MUX_MEDIA_ORIGIN = "https://*.mux.com";

const MUX_DATA_ORIGIN = "https://*.litix.io";

const EMBED_FRAME_ORIGINS = [
  "https://www.youtube-nocookie.com",
  "https://www.loom.com",
  "https://open.spotify.com",
  "https://embed.music.apple.com",
  "https://platform.twitter.com",
  "https://www.instagram.com",
];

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
        "script-src": [
          "self",
          ...appTemplateScriptHashes,
          "unsafe-hashes",
          SVELTE_EVENT_REPLAY_HASH,
        ],
        "style-src": ["self", "unsafe-inline"],
        "img-src": ["self", "data:", "blob:", "https:"],
        "font-src": ["self", "data:"],
        "connect-src": [
          "self",
          ...backendOrigins,
          ...assetOrigins,
          MUX_MEDIA_ORIGIN,
          MUX_DATA_ORIGIN,
        ],
        "media-src": ["self", "blob:", ...backendOrigins, ...assetOrigins, MUX_MEDIA_ORIGIN],
        "worker-src": ["self", "blob:"],
        "frame-src": EMBED_FRAME_ORIGINS,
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

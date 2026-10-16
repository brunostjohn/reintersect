import { SDK_EFFECT_VERSIONS } from "#buildInfo";

export const TEMPLATE_VERSIONS = {
  ...SDK_EFFECT_VERSIONS,
  "@types/bun": "^1.3.12",
  "@types/node": "^24.19.0",
  "@types/react": "^19.2.0",
  "@valibot/to-json-schema": "^1.8.0",
  arktype: "^2.2.5",
  esbuild: "^0.27.0",
  hono: "^4.13.9",
  miniflare: "^4.20251202.1",
  next: "^16.3.6",
  react: "^19.2.0",
  "react-dom": "^19.2.0",
  typescript: "^6.0.3",
  valibot: "^1.5.0",
  vitest: "^5.0.4",
  zod: "^4.4.3",
} as const;

export type TemplatePackage = keyof typeof TEMPLATE_VERSIONS;

export type TemplateVersions = Readonly<Record<TemplatePackage, string>>;

export const EFFECT_TEMPLATE_VERSIONS = {
  ...TEMPLATE_VERSIONS,
  vitest: "^3.2.0",
} as const satisfies TemplateVersions;

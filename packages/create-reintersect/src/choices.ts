import type { Choice, PackageManager, SchemaLibrary, Template } from "./types";

export const TEMPLATES = [
  "hosted",
  "next",
  "hono-bun",
  "effect",
] as const satisfies ReadonlyArray<Template>;

export const SCHEMA_LIBRARIES = [
  "zod",
  "arktype",
  "valibot",
] as const satisfies ReadonlyArray<SchemaLibrary>;

export const DEFAULT_TEMPLATE: Template = "hosted";

export const DEFAULT_SCHEMA: SchemaLibrary = "zod";

export const TEMPLATE_CHOICES: ReadonlyArray<Choice<Template>> = [
  { value: "hosted", label: "Reintersect hosting", hint: "Reintersect runs it on Workers" },
  { value: "next", label: "Next.js route", hint: "Serve it from a Next.js app" },
  { value: "hono-bun", label: "Hono on Bun", hint: "Serve it from a Hono server" },
  { value: "effect", label: "Effect", hint: "Serve it with Effect's HttpLayerRouter" },
];

export const SCHEMA_CHOICES: ReadonlyArray<Choice<SchemaLibrary>> = [
  { value: "zod", label: "Zod", hint: "recommended" },
  { value: "arktype", label: "ArkType" },
  { value: "valibot", label: "Valibot" },
];

export const PACKAGE_MANAGER_CHOICES: ReadonlyArray<Choice<PackageManager>> = [
  { value: "npm", label: "npm" },
  { value: "pnpm", label: "pnpm" },
  { value: "bun", label: "Bun" },
];

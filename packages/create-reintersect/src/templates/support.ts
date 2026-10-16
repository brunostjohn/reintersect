import type { PackageManagerChoice, ProjectName, Stack } from "#types";
import { Array } from "effect";
import { pnpmVersionOf } from "#packageManager";
import { TASKS_URL_DEFAULT } from "./schemas";

export const NEXT_ROUTE = `import { app } from "@/reintersect/app";

const serve = (request: Request) => app.fetch(request);

export {
  serve as DELETE,
  serve as GET,
  serve as HEAD,
  serve as OPTIONS,
  serve as PATCH,
  serve as POST,
  serve as PUT,
};
`;

export const honoServer = (name: ProjectName) => `import { Hono } from "hono";
import { app } from "./app";

const server = new Hono();

server.get("/", (context) => context.text("${name.title} is running."));
server.mount("/api", (request) => app.fetch(request));

Bun.serve({ port: Number(Bun.env.PORT ?? 3000), fetch: server.fetch });
`;

const IGNORED = [
  "node_modules",
  "dist",
  ".reintersect",
  ".dev.vars",
  ".env",
  ".env.*",
  "!.env.example",
  "*.tsbuildinfo",
  "coverage",
];

const NEXT_IGNORED = [".next", "next-env.d.ts"];

export const gitignore = (stack: Stack) =>
  `${Array.join(stack.template === "next" ? [...IGNORED, ...NEXT_IGNORED] : IGNORED, "\n")}\n`;

export const DEV_VARS_EXAMPLE = `TASKS_URL=${TASKS_URL_DEFAULT}
`;

export const ENV_EXAMPLE = `REINTERSECT_APP_CLIENT_ID=
REINTERSECT_APP_CLIENT_SECRET=
REINTERSECT_APP_SIGNING_SECRET=
TASKS_URL=${TASKS_URL_DEFAULT}
`;

const PNPM_BUILDS = ["esbuild", "workerd"];

export const pnpmWorkspace = (choice: PackageManagerChoice) => {
  const major = Number.parseInt(pnpmVersionOf(choice), 10);
  const builds = Array.map(PNPM_BUILDS, (name) => `  ${name}: true`);
  const legacyBuilds = Array.map(PNPM_BUILDS, (name) => `  - ${name}`);

  return major >= 11
    ? `allowBuilds:\n${Array.join(builds, "\n")}\n`
    : `onlyBuiltDependencies:\n${Array.join(legacyBuilds, "\n")}\n`;
};

export const CLAUDE_MD = "@AGENTS.md\n";

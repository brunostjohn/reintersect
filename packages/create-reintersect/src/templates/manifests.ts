import type { ProjectPlan, SchemaLibrary, Stack } from "#types";
import type { TemplatePackage, TemplateVersions } from "./versions";
import { Array, Match, Option, Order } from "effect";
import { pnpmVersionOf } from "#packageManager";
import { jsonFile, sourceDirectory } from "./layout";
import { EFFECT_TEMPLATE_VERSIONS, TEMPLATE_VERSIONS } from "./versions";

interface TemplatePackages {
  readonly scripts: Readonly<Record<string, string>>;
  readonly dependencies: ReadonlyArray<TemplatePackage>;
  readonly devDependencies: ReadonlyArray<TemplatePackage>;
  readonly versions: TemplateVersions;
}

const SCHEMA_PACKAGES = {
  arktype: ["arktype"],
  zod: ["zod"],
  valibot: ["valibot", "@valibot/to-json-schema"],
} as const satisfies Record<SchemaLibrary, ReadonlyArray<TemplatePackage>>;

const scriptsWith = (scripts: Readonly<Record<string, string>>) => ({
  dev: "reintersect dev",
  ...scripts,
  deploy: "reintersect deploy",
  check: "reintersect check",
  test: "vitest run",
  typecheck: "tsc --noEmit",
});

const packagesOf = (stack: Stack): TemplatePackages =>
  Match.value(stack).pipe(
    Match.when(
      { template: "hosted" },
      ({ schema }): TemplatePackages => ({
        scripts: scriptsWith({ build: "reintersect build" }),
        dependencies: SCHEMA_PACKAGES[schema],
        devDependencies: ["esbuild", "miniflare", "typescript", "vitest"],
        versions: TEMPLATE_VERSIONS,
      }),
    ),
    Match.when(
      { template: "next" },
      ({ schema }): TemplatePackages => ({
        scripts: scriptsWith({ "dev:next": "next dev", build: "next build", start: "next start" }),
        dependencies: [...SCHEMA_PACKAGES[schema], "next", "react", "react-dom"],
        devDependencies: ["@types/node", "@types/react", "esbuild", "typescript", "vitest"],
        versions: TEMPLATE_VERSIONS,
      }),
    ),
    Match.when(
      { template: "hono-bun" },
      ({ schema }): TemplatePackages => ({
        scripts: scriptsWith({
          "dev:server": "bun --watch src/server.ts",
          build: "bun build src/server.ts --target=bun --outdir=dist",
          start: "bun src/server.ts",
        }),
        dependencies: [...SCHEMA_PACKAGES[schema], "hono"],
        devDependencies: ["@types/bun", "esbuild", "typescript", "vitest"],
        versions: TEMPLATE_VERSIONS,
      }),
    ),
    Match.when(
      { template: "effect" },
      (): TemplatePackages => ({
        scripts: scriptsWith({
          build:
            "esbuild src/server.ts --bundle --platform=node --format=esm --packages=external --outfile=dist/server.mjs",
          start: "node --env-file-if-exists=.env dist/server.mjs",
        }),
        dependencies: ["effect", "@effect/platform", "@effect/platform-node"],
        devDependencies: ["@effect/vitest", "@types/node", "esbuild", "typescript", "vitest"],
        versions: EFFECT_TEMPLATE_VERSIONS,
      }),
    ),
    Match.exhaustive,
  );

const byName = Order.mapInput(Order.string, ([name]: readonly [string, string]) => name);

interface VersionsOfOptions {
  readonly names: ReadonlyArray<TemplatePackage>;
  readonly versions: TemplateVersions;
  readonly pinned?: Readonly<Record<string, string>>;
}

const versionsOf = ({ names, versions, pinned = {} }: VersionsOfOptions) =>
  Object.fromEntries(
    Array.sort(
      [...Object.entries(pinned), ...Array.map(names, (name) => [name, versions[name]] as const)],
      byName,
    ),
  );

export const packageManagerPin = (plan: ProjectPlan) =>
  Option.liftPredicate(plan.packageManager, ({ name }) => name === "pnpm").pipe(
    Option.map((pnpm) => `pnpm@${pnpmVersionOf(pnpm)}`),
  );

export const packageJson = (plan: ProjectPlan) => {
  const { dependencies, devDependencies, scripts, versions } = packagesOf(plan.stack);
  const entry =
    plan.stack.template === "next" ? `${sourceDirectory(plan.stack)}/app.ts` : undefined;

  return jsonFile({
    name: plan.name.packageName,
    version: "0.0.0",
    private: true,
    type: "module",
    scripts,
    ...(entry === undefined ? {} : { reintersect: { entry } }),
    dependencies: versionsOf({
      names: dependencies,
      versions,
      pinned: { "@reintersect/sdk": `^${plan.sdkVersion}` },
    }),
    devDependencies: versionsOf({ names: devDependencies, versions }),
    ...Option.match(packageManagerPin(plan), {
      onNone: () => ({}),
      onSome: (packageManager) => ({ packageManager }),
    }),
  });
};

import type { GeneratedFile, Stack } from "./types";
import { describe, expect, it } from "@effect/vitest";
import { DEPLOY_WORKFLOW_PATH, deployWorkflow } from "@reintersect/deploy-action/workflow";
import { Array, Option, Schema } from "effect";
import { generateProject, SKILL_PATH } from "#templates/index";
import {
  WORKSPACE_CONFIGURATION_PATH,
  workspaceConfiguration,
} from "#templates/workspaceConfiguration";
import { ALL_STACKS, stackLabel, TEST_SDK_VERSION, testPlan } from "./testFixtures";

const PackageJsonSchema = Schema.parseJson(
  Schema.Struct({
    name: Schema.String,
    scripts: Schema.Record({ key: Schema.String, value: Schema.String }),
    dependencies: Schema.Record({ key: Schema.String, value: Schema.String }),
    devDependencies: Schema.Record({ key: Schema.String, value: Schema.String }),
    packageManager: Schema.optional(Schema.String),
  }),
);

const TsconfigSchema = Schema.parseJson(
  Schema.Struct({
    compilerOptions: Schema.Struct({ jsx: Schema.String, jsxImportSource: Schema.String }),
  }),
);

const contentOf = (files: ReadonlyArray<GeneratedFile>, path: string) =>
  Option.getOrThrowWith(
    Array.findFirst(files, (file) => file.path === path),
    () => new Error(`${path} was not generated`),
  ).content;

const pathsOf = (files: ReadonlyArray<GeneratedFile>) => Array.map(files, ({ path }) => path);

const filesFor = (stack: Stack) => generateProject(testPlan({ stack }));

const COMMON_FILES = [
  "package.json",
  ".dev.vars.example",
  "tsconfig.json",
  ".gitignore",
  "README.md",
  "AGENTS.md",
  "CLAUDE.md",
  SKILL_PATH,
  DEPLOY_WORKFLOW_PATH,
  WORKSPACE_CONFIGURATION_PATH,
];

describe("generateProject", () => {
  describe.each(Array.map(ALL_STACKS, (stack) => [stackLabel(stack), stack] as const))(
    "%s",
    (_label, stack) => {
      const files = filesFor(stack);
      const source = stack.template === "next" ? "src/reintersect" : "src";

      it("writes the shared files and the example app", () => {
        expect(pathsOf(files)).toEqual(
          expect.arrayContaining([
            ...COMMON_FILES,
            ...Array.map(
              [
                "app.ts",
                "app.test.ts",
                "schemas.ts",
                "tasks.ts",
                "taskBlock.tsx",
                "taskReference.ts",
                "taskCommand.tsx",
                "fileAsTask.tsx",
              ],
              (name) => `${source}/${name}`,
            ),
          ]),
        );
      });

      it("pins the SDK version and the reintersect scripts", () => {
        const manifest = Schema.decodeUnknownSync(PackageJsonSchema)(
          contentOf(files, "package.json"),
        );

        expect(manifest.name).toBe("launch-tasks");
        expect(manifest.dependencies["@reintersect/sdk"]).toBe(`^${TEST_SDK_VERSION}`);
        expect(manifest.scripts).toMatchObject({
          dev: "reintersect dev",
          deploy: "reintersect deploy",
          check: "reintersect check",
          test: "vitest run",
          typecheck: "tsc --noEmit",
        });
        expect(manifest.scripts.build).toBeDefined();
        expect(contentOf(files, "package.json")).not.toContain("workspace:");
        expect(contentOf(files, "package.json")).not.toContain("catalog:");
      });

      it("uses the SDK JSX import source", () => {
        const { compilerOptions } = Schema.decodeUnknownSync(TsconfigSchema)(
          contentOf(files, "tsconfig.json"),
        );

        expect(compilerOptions).toEqual({ jsx: "react-jsx", jsxImportSource: "@reintersect/sdk" });
      });

      it("exports the app as a named const and never as a default", () => {
        const app = contentOf(files, `${source}/app.ts`);

        expect(app).toMatch(/^export const app = /mu);
        Array.forEach(
          Array.filter(files, ({ path }) => /\.tsx?$/u.test(path)),
          ({ content }) => expect(content).not.toMatch(/export default/u),
        );
      });

      it("keeps product rules in every file", () => {
        Array.forEach(files, ({ content }) => {
          expect(content).not.toContain("—");
          expect(content).not.toMatch(/\bRei\b/u);
          expect(content.toLowerCase()).not.toContain("unfurl");
        });
      });

      it("points CLAUDE.md at AGENTS.md and ships the SDK skill", () => {
        expect(contentOf(files, "CLAUDE.md")).toBe("@AGENTS.md\n");
        expect(contentOf(files, "AGENTS.md")).toContain(SKILL_PATH);
        expect(contentOf(files, SKILL_PATH)).toMatch(/^---\nname: reintersect-app\ndescription: /u);
      });

      it("deploys with the reintersect/deploy action", () => {
        expect(contentOf(files, DEPLOY_WORKFLOW_PATH)).toBe(
          deployWorkflow({ packageManager: "npm" }),
        );
      });
    },
  );
});

describe("template details", () => {
  it("adds workerd tooling only to the hosted template", () => {
    const hosted = Schema.decodeUnknownSync(PackageJsonSchema)(
      contentOf(filesFor({ template: "hosted", schema: "arktype" }), "package.json"),
    );

    expect(Object.keys(hosted.devDependencies)).toEqual([
      "esbuild",
      "miniflare",
      "typescript",
      "vitest",
    ]);
    expect(Object.keys(hosted.dependencies)).toEqual(["@reintersect/sdk", "arktype"]);
  });

  it.each([
    ["zod", ["@reintersect/sdk", "zod"]],
    ["valibot", ["@reintersect/sdk", "@valibot/to-json-schema", "valibot"]],
  ] as const)("depends on %s for its schemas", (schema, dependencies) => {
    const files = filesFor({ template: "hosted", schema });
    const manifest = Schema.decodeUnknownSync(PackageJsonSchema)(contentOf(files, "package.json"));

    expect(Object.keys(manifest.dependencies)).toEqual(dependencies);
    expect(contentOf(files, "src/schemas.ts")).toContain(`from "${dependencies.at(-1)}"`);
  });

  it("writes the hosted app without an endpoint and with a .dev.vars example", () => {
    const files = filesFor({ template: "hosted", schema: "arktype" });

    expect(contentOf(files, "src/app.ts")).not.toContain("endpoint");
    expect(pathsOf(files)).toContain(".dev.vars.example");
    expect(pathsOf(files)).not.toContain(".env.example");
  });

  it.each(["next", "hono-bun", "effect"] as const)(
    "self-hosts %s at an endpoint with app credentials",
    (template) => {
      const stack: Stack = template === "effect" ? { template } : { template, schema: "arktype" };
      const files = filesFor(stack);
      const app = contentOf(files, template === "next" ? "src/reintersect/app.ts" : "src/app.ts");

      expect(app).toContain('hosting: "self"');
      expect(app).toContain('endpoint: "https://launch-tasks.example.com/api/reintersect"');
      expect(contentOf(files, ".env.example")).toMatch(
        /^REINTERSECT_APP_CLIENT_ID=\nREINTERSECT_APP_CLIENT_SECRET=\n/u,
      );
    },
  );

  it("mounts the next template as a catch-all for every method the SDK serves under /api", () => {
    const files = filesFor({ template: "next", schema: "zod" });
    const route = contentOf(files, "src/app/api/[[...path]]/route.ts");

    expect(pathsOf(files)).not.toContain("src/app/api/reintersect/route.ts");
    expect(route).toContain("const serve = (request: Request) => app.fetch(request);");
    Array.forEach(["DELETE", "GET", "HEAD", "OPTIONS", "PATCH", "POST", "PUT"], (method) =>
      expect(route).toContain(`serve as ${method},`),
    );
    expect(contentOf(files, "src/reintersect/app.ts")).toContain(
      'endpoint: "https://launch-tasks.example.com/api/reintersect"',
    );
  });

  it("mounts each self-hosted template its own way", () => {
    expect(contentOf(filesFor({ template: "hono-bun", schema: "zod" }), "src/server.ts")).toContain(
      'server.mount("/api", (request) => app.fetch(request));',
    );
    expect(contentOf(filesFor({ template: "effect" }), "src/server.ts")).toContain(
      'ReintersectApp.layer(app, { path: "/api/reintersect" })',
    );
  });

  it("builds the effect template on Effect Schema, generators, Layers and @effect/vitest", () => {
    const files = filesFor({ template: "effect" });

    expect(contentOf(files, "src/schemas.ts")).toContain('import { Schema } from "effect";');
    expect(contentOf(files, "src/taskBlock.tsx")).toContain('from "@reintersect/sdk/effect/app"');
    expect(contentOf(files, "src/taskBlock.tsx")).toContain("function* ({ args })");
    expect(contentOf(files, "src/app.ts")).toContain("Tasks.Default");
    expect(contentOf(files, "src/app.test.ts")).toContain('from "@effect/vitest"');
  });

  it.each([
    ["npm", "npm ci"],
    ["pnpm", "pnpm install --frozen-lockfile"],
    ["bun", "bun install --frozen-lockfile"],
  ] as const)("installs with %s in the workflow and the docs", (name, install) => {
    const files = generateProject(
      testPlan({
        stack: { template: "hosted", schema: "arktype" },
        packageManager: { name, version: Option.none() },
      }),
    );

    expect(contentOf(files, DEPLOY_WORKFLOW_PATH)).toContain(`        run: ${install}\n`);
    expect(contentOf(files, "README.md")).toContain(`${name} install`);
    expect(pathsOf(files).includes("pnpm-workspace.yaml")).toBe(name === "pnpm");
    expect(contentOf(files, WORKSPACE_CONFIGURATION_PATH)).toBe(
      workspaceConfiguration({ packageManager: name, packageManagerPinned: name === "pnpm" }),
    );
    expect(contentOf(files, WORKSPACE_CONFIGURATION_PATH)).toContain(`command = "${install}"`);
  });

  it.each([
    ["npm", "npx reintersect"],
    ["pnpm", "pnpm exec reintersect"],
    ["bun", "bunx reintersect"],
  ] as const)("sends %s sandbox agents to a preview deploy after the local flow", (name, cli) => {
    const files = generateProject(
      testPlan({
        stack: { template: "hosted", schema: "arktype" },
        packageManager: { name, version: Option.none() },
      }),
    );

    Array.forEach(["AGENTS.md", SKILL_PATH], (path) => {
      const content = contentOf(files, path);

      expect(content).toContain(`\`${cli} check --json\``);
      expect(content).toContain(`\`${cli} build\``);
      expect(content).toContain(`\`${cli} deploy --preview --json\``);
      expect(content).toContain("https://developers.reintersect.com/llms.txt");
      expect(content).toContain("## In a Reintersect sandbox");
      expect(content.split("## In a Reintersect sandbox")[0]).toContain(`${cli} login`);
    });
  });

  it("skips the sandbox build step for self-hosted templates and points at the endpoint", () => {
    const files = generateProject(
      testPlan({
        stack: { template: "next", schema: "arktype" },
        packageManager: { name: "npm", version: Option.none() },
      }),
    );

    Array.forEach(["AGENTS.md", SKILL_PATH], (path) => {
      const sandbox = contentOf(files, path).split("## In a Reintersect sandbox")[1] ?? "";

      expect(sandbox).toContain("`npx reintersect deploy --preview --json`");
      expect(sandbox).not.toContain("`npx reintersect build`");
      expect(sandbox).toContain("Deploy that server first");
    });
  });

  it("names the repository tools and keeps reintersect.toml in the sandbox section", () => {
    const files = generateProject(
      testPlan({
        stack: { template: "hosted", schema: "zod" },
        packageManager: { name: "npm", version: Option.none() },
      }),
    );

    Array.forEach(["AGENTS.md", SKILL_PATH], (path) => {
      const sandbox = contentOf(files, path).split("## In a Reintersect sandbox")[1] ?? "";

      Array.forEach(
        [
          "CloneHostedRepository",
          "PullHostedRepository",
          "CreateHostedRepository",
          "PushHostedRepository",
          "OpenRepository",
        ],
        (tool) => expect(sandbox).toContain(`\`${tool}\``),
      );
      expect(sandbox).toContain(
        "Keep it: when you change the package manager or tooling, update it, never delete it.",
      );
    });
  });

  it("pins pnpm and allows the workerd builds", () => {
    const files = generateProject(
      testPlan({
        stack: { template: "hosted", schema: "arktype" },
        packageManager: { name: "pnpm", version: Option.some("10.4.0") },
      }),
    );
    const manifest = Schema.decodeUnknownSync(PackageJsonSchema)(contentOf(files, "package.json"));

    expect(manifest.packageManager).toBe("pnpm@10.4.0");
    expect(contentOf(files, "pnpm-workspace.yaml")).toBe(
      "onlyBuiltDependencies:\n  - esbuild\n  - workerd\n",
    );
  });
});

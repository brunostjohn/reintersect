import type { HarnessV1, HarnessV1Bootstrap, HarnessV1BootstrapFile } from "@ai-sdk/harness";
import type { Experimental_SandboxSession } from "@ai-sdk/provider-utils";
import { readdirSync, readFileSync } from "node:fs";
import { posix } from "node:path";
import { createHarnessSandboxTemplate } from "@ai-sdk/harness/agent";
import { createClaudeCode } from "@ai-sdk/harness-claude-code";
import { createCodex } from "@ai-sdk/harness-codex";
import { describe, expect, it } from "@effect/vitest";
import { Schema } from "effect";
import { CLAUDE_AGENT_SDK_VERSION, CLAUDE_CODE_VERSION } from "#ai/adapters/claudeCode/constants";
import { harnessBootstraps } from "#ai/harness/bootstrap";
import { CODEX_CLIENT_VERSION } from "#services/userModelCredentials/adapters/codex/constants";

interface RecordedRun {
  readonly command: string;
  readonly workingDirectory?: string;
}

const IMAGE_HOME = "/reintersect";
const IMAGE_FILES = new URL("../../../../../sandbox/harness/", import.meta.url);

const ImageBootstrap = Schema.Struct({
  source: Schema.String,
  directory: Schema.String,
  marker: Schema.String,
  commands: Schema.Array(Schema.String),
});

const imageBootstraps = Schema.decodeUnknownSync(
  Schema.Struct({ claudeCode: ImageBootstrap, codex: ImageBootstrap }),
)(JSON.parse(readFileSync(new URL("bootstraps.json", IMAGE_FILES), "utf8")), {
  onExcessProperty: "error",
});

const TARGETS = [
  {
    kind: "claudeCode",
    adapter: createClaudeCode(),
    pins: {
      "@anthropic-ai/claude-agent-sdk": CLAUDE_AGENT_SDK_VERSION,
      "@anthropic-ai/claude-code": CLAUDE_CODE_VERSION,
    },
  },
  {
    kind: "codex",
    adapter: createCodex(),
    pins: { "@openai/codex": CODEX_CLIENT_VERSION },
  },
] as const;

const fileContent = (recipe: HarnessV1Bootstrap | undefined, name: string) =>
  recipe?.files.find((file) => file.path.endsWith(`/${name}`))?.content ?? "";

const lockfileImporter = (name: string, version: string) =>
  `'${name}':\n        specifier: ${version}\n        version: ${version}`;

const unsupported = () => Promise.reject(new Error("unsupported in the image recorder"));

const prepareImage = async (harness: HarnessV1) => {
  const writes: Array<HarnessV1BootstrapFile> = [];
  const runs: Array<RecordedRun> = [];
  const session: Experimental_SandboxSession = {
    description: "image recorder",
    readFile: () => Promise.resolve(null),
    readBinaryFile: () => Promise.resolve(null),
    readTextFile: () => Promise.resolve(null),
    writeFile: unsupported,
    writeBinaryFile: unsupported,
    writeTextFile: ({ path, content }) => {
      writes.push({ path, content });

      return Promise.resolve();
    },
    spawn: unsupported,
    run: ({ command, workingDirectory }) => {
      runs.push({ command, workingDirectory });

      return Promise.resolve({
        exitCode: 0,
        stdout: command === 'printf "%s" "$HOME"' ? IMAGE_HOME : "",
        stderr: "",
      });
    },
  };
  const template = await createHarnessSandboxTemplate({ harnesses: [harness] });

  await template?.prepare({ session });

  return { writes, runs };
};

describe.each(TARGETS)("$kind bootstrap recipe", ({ kind, adapter, pins }) => {
  const recipe = harnessBootstraps[kind];

  it("matches the installed adapter's recipe, bridge and commands", async () => {
    const installed = await adapter.getBootstrap?.();

    expect(recipe.harnessId).toBe(installed?.harnessId);
    expect(recipe.bootstrapDir).toBe(installed?.bootstrapDir);
    expect(recipe.commands).toEqual(installed?.commands);
    expect(recipe.files.map((file) => file.path)).toEqual(
      installed?.files.map((file) => file.path),
    );
    expect(fileContent(recipe, "bridge.mjs")).toBe(fileContent(installed, "bridge.mjs"));
  });

  it("pins the CLI versions in the bridge manifest", async () => {
    const installed = await adapter.getBootstrap?.();
    const manifest = JSON.parse(fileContent(recipe, "package.json"));
    const installedManifest = JSON.parse(fileContent(installed, "package.json"));

    expect(manifest).toEqual({
      ...installedManifest,
      dependencies: { ...installedManifest.dependencies, ...pins },
    });
  });

  it("locks the pinned CLI versions", () => {
    const lockfile = fileContent(recipe, "pnpm-lock.yaml");

    for (const [name, version] of Object.entries(pins)) {
      expect(lockfile).toContain(lockfileImporter(name, version));
    }
  });

  it("bakes the recipe into the sandbox image under the marker the runtime checks", async () => {
    const image = imageBootstraps[kind];
    const { writes, runs } = await prepareImage({
      ...adapter,
      getBootstrap: () => Promise.resolve(recipe),
    });
    const files = writes.slice(0, -1);

    expect(writes.at(-1)).toEqual({ path: `${image.directory}/${image.marker}`, content: "" });
    expect(runs.filter((run) => run.workingDirectory === image.directory)).toEqual(
      image.commands.map((command) => ({ command, workingDirectory: image.directory })),
    );
    expect(readdirSync(new URL(`${image.source}/`, IMAGE_FILES)).sort()).toEqual(
      files.map((file) => posix.basename(file.path)).sort(),
    );

    for (const file of files) {
      const baked = new URL(`${image.source}/${posix.basename(file.path)}`, IMAGE_FILES);

      expect(posix.dirname(file.path)).toBe(image.directory);
      expect(readFileSync(baked, "utf8")).toBe(file.content);
    }
  });
});

describe("sandbox image harness files", () => {
  it("hold one folder per harness beside the index and nothing stale", () => {
    expect(readdirSync(IMAGE_FILES).sort()).toEqual(
      [...Object.values(imageBootstraps).map((image) => image.source), "bootstraps.json"].sort(),
    );
  });
});

describe("claudeCode bootstrap workspace", () => {
  it("allows the pinned CLI build and no other version", () => {
    const workspace = fileContent(harnessBootstraps.claudeCode, "pnpm-workspace.yaml");

    expect(workspace).toContain(`'@anthropic-ai/claude-code@${CLAUDE_CODE_VERSION}': true`);
    expect(workspace.match(/@anthropic-ai\/claude-code@[\d.]+/g)).toEqual([
      `@anthropic-ai/claude-code@${CLAUDE_CODE_VERSION}`,
    ]);
  });
});

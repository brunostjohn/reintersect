import type { HarnessV1, HarnessV1Bootstrap } from "@ai-sdk/harness";
import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { createClaudeCode } from "@ai-sdk/harness-claude-code";
import { createCodex } from "@ai-sdk/harness-codex";
import { CLAUDE_AGENT_SDK_VERSION, CLAUDE_CODE_VERSION } from "#ai/adapters/claudeCode/constants";
import { CODEX_CLIENT_VERSION } from "#services/userModelCredentials/adapters/codex/constants";

interface BootstrapTarget {
  readonly output: string;
  readonly adapter: HarnessV1;
  readonly pins: Readonly<Record<string, string>>;
}

interface BridgeManifest {
  readonly dependencies: Readonly<Record<string, string>>;
}

const SANDBOX_PNPM_VERSION = "11.27.1";
const MINIMUM_RELEASE_AGE_MINUTES = 10_080;
const OUTPUT_DIRECTORY = new URL("../src/ai/harness/", import.meta.url);

const TARGETS: ReadonlyArray<BootstrapTarget> = [
  {
    output: "claudeCodeBootstrap.json",
    adapter: createClaudeCode(),
    pins: {
      "@anthropic-ai/claude-agent-sdk": CLAUDE_AGENT_SDK_VERSION,
      "@anthropic-ai/claude-code": CLAUDE_CODE_VERSION,
    },
  },
  {
    output: "codexBootstrap.json",
    adapter: createCodex(),
    pins: { "@openai/codex": CODEX_CLIENT_VERSION },
  },
];

const fileContent = (recipe: HarnessV1Bootstrap, name: string) =>
  recipe.files.find((file) => basename(file.path) === name)?.content;

const requireFileContent = (recipe: HarnessV1Bootstrap, name: string) => {
  const content = fileContent(recipe, name);

  if (content === undefined) throw new Error(`${recipe.harnessId} bootstrap lacks ${name}`);

  return content;
};

const pinManifest = (manifest: BridgeManifest, pins: BootstrapTarget["pins"]) => {
  const missing = Object.keys(pins).filter((name) => manifest.dependencies[name] === undefined);

  if (missing.length > 0) throw new Error(`Bridge manifest lacks ${missing.join(", ")}`);

  return `${JSON.stringify({ ...manifest, dependencies: { ...manifest.dependencies, ...pins } }, null, 2)}\n`;
};

interface PinWorkspaceOptions {
  readonly workspace: string;
  readonly manifest: BridgeManifest;
  readonly pins: BootstrapTarget["pins"];
}

const pinWorkspace = ({ workspace, manifest, pins }: PinWorkspaceOptions) =>
  Object.entries(pins).reduce(
    (content, [name, version]) =>
      content.replaceAll(`${name}@${manifest.dependencies[name]}`, `${name}@${version}`),
    workspace,
  );

const generateLockfile = async (
  files: Readonly<Record<string, string>>,
  pins: BootstrapTarget["pins"],
) => {
  const directory = await mkdtemp(join(tmpdir(), "harness-bootstrap-"));
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([key]) => !/^(npm|pnpm)_config_/i.test(key)),
  );
  const sandboxPnpm = (args: ReadonlyArray<string>) =>
    execFileSync("pnpm", ["dlx", `pnpm@${SANDBOX_PNPM_VERSION}`, ...args], {
      cwd: directory,
      env,
      stdio: "inherit",
    });

  try {
    await Promise.all(
      Object.entries(files).map(([name, content]) => writeFile(join(directory, name), content)),
    );
    sandboxPnpm([
      "install",
      "--lockfile-only",
      `--config.minimum-release-age=${MINIMUM_RELEASE_AGE_MINUTES}`,
      ...Object.keys(pins).map((name) => `--config.minimum-release-age-exclude=${name}*`),
    ]);
    sandboxPnpm(["install", "--frozen-lockfile", "--lockfile-only"]);

    return await readFile(join(directory, "pnpm-lock.yaml"), "utf8");
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
};

const generate = async ({ output, adapter, pins }: BootstrapTarget) => {
  const recipe = await adapter.getBootstrap?.();

  if (recipe === undefined) throw new Error(`${adapter.harnessId} has no bootstrap recipe`);

  const manifest: BridgeManifest = JSON.parse(requireFileContent(recipe, "package.json"));
  const workspace = fileContent(recipe, "pnpm-workspace.yaml");
  const pinned: Record<string, string> = {
    "package.json": pinManifest(manifest, pins),
    ...(workspace === undefined
      ? {}
      : { "pnpm-workspace.yaml": pinWorkspace({ workspace, manifest, pins }) }),
  };
  const lockfile = await generateLockfile(pinned, pins);
  const contents: Record<string, string> = { ...pinned, "pnpm-lock.yaml": lockfile };

  const pinnedRecipe: HarnessV1Bootstrap = {
    harnessId: recipe.harnessId,
    bootstrapDir: recipe.bootstrapDir,
    files: recipe.files.map((file) => ({
      path: file.path,
      content: contents[basename(file.path)] ?? file.content,
    })),
    commands: recipe.commands,
  };

  await writeFile(new URL(output, OUTPUT_DIRECTORY), `${JSON.stringify(pinnedRecipe, null, 2)}\n`);
};

for (const target of TARGETS) {
  await generate(target);
}

import type { HarnessV1, HarnessV1BootstrapFile } from "@ai-sdk/harness";
import type { Experimental_SandboxSession } from "@ai-sdk/provider-utils";
import type { HarnessKind } from "#ai/harness/types";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { posix } from "node:path";
import { createHarnessSandboxTemplate } from "@ai-sdk/harness/agent";
import { createClaudeCode } from "@ai-sdk/harness-claude-code";
import { createCodex } from "@ai-sdk/harness-codex";
import { harnessBootstraps } from "#ai/harness/bootstrap";

interface RecordedRun {
  readonly command: string;
  readonly workingDirectory?: string;
}

const IMAGE_HOME = "/reintersect";
const HOME_PROBE = 'printf "%s" "$HOME"';
const MARKER_PATTERN = /^\.bootstrap-[0-9a-f]+\.ok$/;
const OUTPUT_DIRECTORY = new URL("../../../sandbox/harness/", import.meta.url);

const ADAPTERS: Readonly<Record<HarnessKind, HarnessV1>> = {
  claudeCode: createClaudeCode(),
  codex: createCodex(),
};

const unsupported = () =>
  Promise.reject(new Error("The image recorder only runs commands and writes text files"));

const recordBootstrap = async (kind: HarnessKind) => {
  const writes: Array<HarnessV1BootstrapFile> = [];
  const runs: Array<RecordedRun> = [];
  const session: Experimental_SandboxSession = {
    description: "Reintersect sandbox image recorder",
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
        stdout: command === HOME_PROBE ? IMAGE_HOME : "",
        stderr: "",
      });
    },
  };
  const template = await createHarnessSandboxTemplate({
    harnesses: [
      { ...ADAPTERS[kind], getBootstrap: () => Promise.resolve(harnessBootstraps[kind]) },
    ],
  });

  if (template === undefined) throw new Error(`${kind} has no sandbox template`);

  await template.prepare({ session });

  const marker = writes.find((write) => MARKER_PATTERN.test(posix.basename(write.path)));

  if (marker === undefined) throw new Error(`${kind} bootstrap wrote no marker`);

  const directory = posix.dirname(marker.path);
  const files = writes.filter((write) => write !== marker);
  const stray = files.filter((file) => posix.dirname(file.path) !== directory);

  if (stray.length > 0) throw new Error(`${kind} bootstrap writes outside ${directory}`);

  return {
    kind,
    files,
    entry: {
      source: posix.basename(directory),
      directory,
      marker: posix.basename(marker.path),
      commands: runs.filter((run) => run.workingDirectory === directory).map((run) => run.command),
    },
  };
};

const bootstraps = await Promise.all([recordBootstrap("claudeCode"), recordBootstrap("codex")]);

await rm(OUTPUT_DIRECTORY, { recursive: true, force: true });

for (const { files, entry } of bootstraps) {
  const source = new URL(`${entry.source}/`, OUTPUT_DIRECTORY);

  await mkdir(source, { recursive: true });
  await Promise.all(
    files.map((file) => writeFile(new URL(posix.basename(file.path), source), file.content)),
  );
}

await writeFile(
  new URL("bootstraps.json", OUTPUT_DIRECTORY),
  `${JSON.stringify(Object.fromEntries(bootstraps.map(({ kind, entry }) => [kind, entry])), null, 2)}\n`,
);

import { Buffer } from "node:buffer";
import { execFile, spawn } from "node:child_process";
import { access, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { promisify } from "node:util";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import {
  COMMAND_INPUT_SOURCE,
  COMMAND_RUNNER_SOURCE,
  COMMAND_RUNTIME_DIR,
} from "./codingCommandRunner";

const execFilePromise = promisify(execFile);

interface RunnerRunOptions {
  readonly commandId: string;
  readonly sensitiveValues?: ReadonlyArray<string>;
}

const withRunner = async <A>(
  run: (context: {
    readonly runnerPath: string;
    readonly runtimeRoot: string;
    readonly temporaryRoot: string;
    readonly renderedOutput: (commandId: string) => Promise<{
      readonly frames: ReadonlyArray<string>;
      readonly rendered: string;
    }>;
    readonly runCommand: (command: string, options: RunnerRunOptions) => Promise<void>;
  }) => Promise<A>,
) => {
  const temporaryRoot = await mkdtemp("/tmp/reintersect-runner-");
  const runnerPath = join(temporaryRoot, "command-runner.mjs");
  const runtimeRoot = join(temporaryRoot, ".reintersect");
  const source = COMMAND_RUNNER_SOURCE.replace(
    `const root = ${JSON.stringify(COMMAND_RUNTIME_DIR)};`,
    `const root = ${JSON.stringify(runtimeRoot)};`,
  );

  try {
    await writeFile(runnerPath, source);

    return await run({
      runnerPath,
      runtimeRoot,
      temporaryRoot,
      renderedOutput: async (commandId) => {
        const output = await readFile(
          join(runtimeRoot, "commands", commandId, "output.ndjson"),
          "utf8",
        );
        const frames = output
          .trim()
          .split("\n")
          .filter(Boolean)
          .map((line) => JSON.parse(line) as { data: string })
          .map(({ data }) => Buffer.from(data, "base64").toString("utf8"));

        return { frames, rendered: frames.join("") };
      },
      runCommand: async (command, options) => {
        await execFilePromise(
          process.execPath,
          [runnerPath, options.commandId, temporaryRoot, Buffer.from(command).toString("base64")],
          {
            env: {
              ...process.env,
              REINTERSECT_SENSITIVE_VALUES: Buffer.from(
                JSON.stringify(options.sensitiveValues ?? []),
              ).toString("base64"),
            },
          },
        );
      },
    });
  } finally {
    await rm(temporaryRoot, { recursive: true, force: true });
  }
};

const syntaxErrors = (source: string) =>
  ts
    .transpileModule(source, {
      compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ESNext },
      reportDiagnostics: true,
    })
    .diagnostics?.filter(({ category }) => category === ts.DiagnosticCategory.Error) ?? [];

describe("coding command modules", () => {
  it.each([
    ["runner", COMMAND_RUNNER_SOURCE],
    ["input", COMMAND_INPUT_SOURCE],
  ])("emits valid %s JavaScript", (_name, source) => {
    expect(syntaxErrors(source)).toStrictEqual([]);
  });

  it("keeps generated helper modules byte-stable for sandbox packaging", () => {
    expect(Buffer.byteLength(COMMAND_RUNNER_SOURCE)).toBe(COMMAND_RUNNER_SOURCE.length);
    expect(Buffer.byteLength(COMMAND_INPUT_SOURCE)).toBe(COMMAND_INPUT_SOURCE.length);
  });

  it("aliases a sandbox root split across process output chunks", async () => {
    const temporaryRoot = await mkdtemp("/tmp/reintersect-runner-");
    const runnerPath = join(temporaryRoot, "command-runner.mjs");
    const runtimeRoot = join(temporaryRoot, ".reintersect");
    const source = COMMAND_RUNNER_SOURCE.replace(
      `const root = ${JSON.stringify(COMMAND_RUNTIME_DIR)};`,
      `const root = ${JSON.stringify(runtimeRoot)};`,
    );

    try {
      await writeFile(runnerPath, source);
      await execFilePromise(process.execPath, [
        runnerPath,
        "command-1",
        temporaryRoot,
        Buffer.from(
          "printf '/vercel/'; sleep 0.05; printf 'sandbox/repositories/example'",
        ).toString("base64"),
      ]);

      const output = await readFile(
        join(runtimeRoot, "commands", "command-1", "output.ndjson"),
        "utf8",
      );
      const rendered = output
        .trim()
        .split("\n")
        .map((line) => JSON.parse(line) as { data: string })
        .map(({ data }) => Buffer.from(data, "base64").toString("utf8"))
        .join("");

      expect(rendered).toBe("/reintersect/sandbox/repositories/example");
    } finally {
      await rm(temporaryRoot, { recursive: true, force: true });
    }
  });

  it("stops a process when its durable output reaches the byte ceiling", async () => {
    const temporaryRoot = await mkdtemp("/tmp/reintersect-runner-");
    const runnerPath = join(temporaryRoot, "command-runner.mjs");
    const runtimeRoot = join(temporaryRoot, ".reintersect");
    const source = COMMAND_RUNNER_SOURCE.replace(
      `const root = ${JSON.stringify(COMMAND_RUNTIME_DIR)};`,
      `const root = ${JSON.stringify(runtimeRoot)};`,
    ).replace("const maxOutputBytes = 16 * 1024 * 1024;", "const maxOutputBytes = 32;");

    try {
      await writeFile(runnerPath, source);
      await expect(
        execFilePromise(process.execPath, [
          runnerPath,
          "command-2",
          temporaryRoot,
          Buffer.from("yes 1234567890").toString("base64"),
        ]),
      ).rejects.toBeDefined();

      const directory = join(runtimeRoot, "commands", "command-2");
      const output = await readFile(join(directory, "output.ndjson"), "utf8");
      const status = JSON.parse(await readFile(join(directory, "status.json"), "utf8")) as {
        outputLimitExceeded: boolean;
      };
      const retained = output
        .trim()
        .split("\n")
        .map((line) => JSON.parse(line) as { data: string })
        .map(({ data }) => Buffer.from(data, "base64").toString("utf8"))
        .join("");

      expect(Buffer.byteLength(retained)).toBeLessThanOrEqual(32);
      expect(status.outputLimitExceeded).toBe(true);
    } finally {
      await rm(temporaryRoot, { recursive: true, force: true });
    }
  });

  it("redacts a secret split across separate output chunks", () =>
    withRunner(async ({ renderedOutput, runCommand }) => {
      await runCommand("printf 'prefix SECRETVA'; sleep 0.3; printf 'LUE123'; printf ' suffix'", {
        commandId: "split-secret",
        sensitiveValues: ["SECRETVALUE123"],
      });

      const { frames, rendered } = await renderedOutput("split-secret");

      expect(rendered).toBe("prefix [Redacted] suffix");
      expect(frames.length).toBeGreaterThanOrEqual(2);
      expect(frames[0]).toBe("prefix ");
    }));

  it("redacts a secret completed only by the final flush", () =>
    withRunner(async ({ renderedOutput, runCommand }) => {
      await runCommand("printf 'SECRETVALUE123'", {
        commandId: "final-secret",
        sensitiveValues: ["SECRETVALUE123"],
      });

      const { rendered } = await renderedOutput("final-secret");

      expect(rendered).toBe("[Redacted]");
    }));

  it("releases a held partial secret unredacted at the final flush", () =>
    withRunner(async ({ renderedOutput, runCommand }) => {
      await runCommand("printf 'SECRETVA'", {
        commandId: "partial-secret",
        sensitiveValues: ["SECRETVALUE123"],
      });

      const { rendered } = await renderedOutput("partial-secret");

      expect(rendered).toBe("SECRETVA");
    }));

  it("redacts the longest matching secret when secrets overlap", () =>
    withRunner(async ({ renderedOutput, runCommand }) => {
      await runCommand("printf 'SECRETVALUE123EXTENDED!'", {
        commandId: "overlapping-secret",
        sensitiveValues: ["SECRETVALUE123", "SECRETVALUE123EXTENDED"],
      });

      const { rendered } = await renderedOutput("overlapping-secret");

      expect(rendered).toBe("[Redacted]!");
    }));

  it("survives stdin delivered after the child closed its input", () =>
    withRunner(async ({ runnerPath, runtimeRoot, temporaryRoot }) => {
      const inputPath = join(temporaryRoot, "command-input.mjs");
      await writeFile(inputPath, COMMAND_INPUT_SOURCE);
      const directory = join(runtimeRoot, "commands", "closed-stdin");
      const socketPath = join(directory, "stdin.sock");
      const runner = spawn(
        process.execPath,
        [
          runnerPath,
          "closed-stdin",
          temporaryRoot,
          Buffer.from("exec 0<&-; sleep 0.5; printf 'alive'").toString("base64"),
        ],
        { env: { ...process.env } },
      );
      const exited = new Promise<number | null>((resolve) => {
        runner.once("close", (code) => resolve(code));
      });

      const socketReady = async () => {
        for (let attempt = 0; attempt < 200; attempt += 1) {
          try {
            await access(socketPath);

            return true;
          } catch {
            await delay(10);
          }
        }

        return false;
      };
      expect(await socketReady()).toBe(true);
      await execFilePromise(process.execPath, [
        inputPath,
        socketPath,
        Buffer.from("late input\n").toString("base64"),
      ]);

      expect(await exited).toBe(0);
      const status = JSON.parse(await readFile(join(directory, "status.json"), "utf8")) as {
        exitCode: number | null;
      };
      expect(status.exitCode).toBe(0);
    }));

  it("preserves an astral character at an output frame boundary", async () => {
    const temporaryRoot = await mkdtemp("/tmp/reintersect-runner-");
    const runnerPath = join(temporaryRoot, "command-runner.mjs");
    const runtimeRoot = join(temporaryRoot, ".reintersect");
    const source = COMMAND_RUNNER_SOURCE.replace(
      `const root = ${JSON.stringify(COMMAND_RUNTIME_DIR)};`,
      `const root = ${JSON.stringify(runtimeRoot)};`,
    );
    const expected = `${"a".repeat(16_383)}😀`;

    try {
      await writeFile(runnerPath, source);
      await execFilePromise(process.execPath, [
        runnerPath,
        "command-3",
        temporaryRoot,
        Buffer.from(`printf '%s' '${expected}'`).toString("base64"),
      ]);

      const output = await readFile(
        join(runtimeRoot, "commands", "command-3", "output.ndjson"),
        "utf8",
      );
      const rendered = output
        .trim()
        .split("\n")
        .map((line) => JSON.parse(line) as { data: string })
        .map(({ data }) => Buffer.from(data, "base64").toString("utf8"))
        .join("");

      expect(rendered).toBe(expected);
    } finally {
      await rm(temporaryRoot, { recursive: true, force: true });
    }
  });
});

import { Buffer } from "node:buffer";
import { execFile, spawn } from "node:child_process";
import { access, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { promisify } from "node:util";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import {
  COMMAND_INPUT_PATH,
  COMMAND_RUNNER_PATH,
  COMMAND_RUNTIME_DIR,
} from "./codingCommandRunner";
import { SANDBOX_WORKSPACE_DIR } from "./codingWorkspaceTypes";

const execFilePromise = promisify(execFile);
const packaged = createRequire(import.meta.url);
const runnerModule = packaged.resolve("@reintersect/sandbox-image/runtime/command-runner.mjs");
const inputModule = packaged.resolve("@reintersect/sandbox-image/runtime/command-input.mjs");

interface RunnerRunOptions {
  readonly commandId: string;
  readonly mode?: "pipe" | "pty";
  readonly sensitiveValues?: ReadonlyArray<string>;
}

const socketReady = async (socketPath: string) => {
  for (const _attempt of Array.from({ length: 200 })) {
    try {
      await access(socketPath);

      return true;
    } catch {
      await delay(10);
    }
  }

  return false;
};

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
  const runtimeRoot = join(temporaryRoot, ".reintersect");

  try {
    return await run({
      runnerPath: runnerModule,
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
          [
            runnerModule,
            options.commandId,
            temporaryRoot,
            Buffer.from(command).toString("base64"),
            ...(options.mode === undefined ? [] : [options.mode]),
          ],
          {
            env: {
              ...process.env,
              REINTERSECT_RUNTIME_DIR: runtimeRoot,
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
    ["runner", runnerModule],
    ["input", inputModule],
  ])("emits valid %s JavaScript", async (_name, modulePath) => {
    expect(syntaxErrors(await readFile(modulePath, "utf8"))).toStrictEqual([]);
  });

  it("keeps the baked runtime modules byte-stable for sandbox packaging", async () => {
    const sources = await Promise.all([
      readFile(runnerModule, "utf8"),
      readFile(inputModule, "utf8"),
    ]);

    for (const source of sources) {
      expect(Buffer.byteLength(source)).toBe(source.length);
    }
  });

  it("runs every command under the baked sandbox workspace root", () => {
    expect(SANDBOX_WORKSPACE_DIR.startsWith("/reintersect/")).toBe(true);
    expect(COMMAND_RUNTIME_DIR.startsWith("/reintersect/")).toBe(true);
    expect(COMMAND_RUNNER_PATH).toBe("/opt/reintersect/runtime/command-runner.mjs");
    expect(COMMAND_INPUT_PATH).toBe("/opt/reintersect/runtime/command-input.mjs");
  });

  it("stops a process when its durable output reaches the byte ceiling", async () => {
    const temporaryRoot = await mkdtemp("/tmp/reintersect-runner-");
    const runnerPath = join(temporaryRoot, "command-runner.mjs");
    const runtimeRoot = join(temporaryRoot, ".reintersect");
    const source = (await readFile(runnerModule, "utf8")).replace(
      "const maxOutputBytes = 16 * 1024 * 1024;",
      "const maxOutputBytes = 32;",
    );

    try {
      await writeFile(runnerPath, source);
      await expect(
        execFilePromise(
          process.execPath,
          [
            runnerPath,
            "command-2",
            temporaryRoot,
            Buffer.from("yes 1234567890").toString("base64"),
          ],
          { env: { ...process.env, REINTERSECT_RUNTIME_DIR: runtimeRoot } },
        ),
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

  it("leaves a sensitive value shorter than four characters in the output", () =>
    withRunner(async ({ renderedOutput, runCommand }) => {
      await runCommand("printf 'turbo 2.10.5'", {
        commandId: "short-sensitive-value",
        sensitiveValues: ["1"],
      });

      const { rendered } = await renderedOutput("short-sensitive-value");

      expect(rendered).toBe("turbo 2.10.5");
    }));

  it("runs a piped command when no mode argument is given", () =>
    withRunner(async ({ renderedOutput, runCommand }) => {
      await runCommand("[ -t 0 ] && printf tty || printf notty", { commandId: "default-mode" });

      const { rendered } = await renderedOutput("default-mode");

      expect(rendered).toBe("notty");
    }));

  it.runIf(process.platform === "linux")("gives a pty command a terminal on stdin", () =>
    withRunner(async ({ renderedOutput, runCommand }) => {
      await runCommand("[ -t 0 ] && printf tty || printf notty", {
        commandId: "pty-terminal",
        mode: "pty",
      });
      await runCommand("[ -t 0 ] && printf tty || printf notty", {
        commandId: "pipe-terminal",
        mode: "pipe",
      });

      expect((await renderedOutput("pty-terminal")).rendered.trim()).toBe("tty");
      expect((await renderedOutput("pipe-terminal")).rendered.trim()).toBe("notty");
    }),
  );

  it.runIf(process.platform === "linux")("propagates the exit code of a pty command", () =>
    withRunner(async ({ runCommand, runtimeRoot }) => {
      await expect(
        runCommand("exit 7", { commandId: "pty-exit", mode: "pty" }),
      ).rejects.toBeDefined();

      const status = JSON.parse(
        await readFile(join(runtimeRoot, "commands", "pty-exit", "status.json"), "utf8"),
      ) as { exitCode: number | null };

      expect(status.exitCode).toBe(7);
    }),
  );

  it.runIf(process.platform === "linux")("answers a prompt from a pty command over stdin", () =>
    withRunner(async ({ renderedOutput, runnerPath, runtimeRoot, temporaryRoot }) => {
      const socketPath = join(runtimeRoot, "commands", "pty-stdin", "stdin.sock");
      const runner = spawn(
        process.execPath,
        [
          runnerPath,
          "pty-stdin",
          temporaryRoot,
          Buffer.from('read -r name; printf "hi %s" "$name"').toString("base64"),
          "pty",
        ],
        { env: { ...process.env, REINTERSECT_RUNTIME_DIR: runtimeRoot } },
      );
      const exited = new Promise<number | null>((resolve) => {
        runner.once("close", (code) => resolve(code));
      });

      expect(await socketReady(socketPath)).toBe(true);
      await execFilePromise(process.execPath, [
        inputModule,
        socketPath,
        Buffer.from("world\r").toString("base64"),
      ]);

      expect(await exited).toBe(0);
      expect((await renderedOutput("pty-stdin")).rendered).toContain("hi world");
    }),
  );

  it("survives stdin delivered after the child closed its input", () =>
    withRunner(async ({ runnerPath, runtimeRoot, temporaryRoot }) => {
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
        { env: { ...process.env, REINTERSECT_RUNTIME_DIR: runtimeRoot } },
      );
      const exited = new Promise<number | null>((resolve) => {
        runner.once("close", (code) => resolve(code));
      });

      expect(await socketReady(socketPath)).toBe(true);
      await execFilePromise(process.execPath, [
        inputModule,
        socketPath,
        Buffer.from("late input\n").toString("base64"),
      ]);

      expect(await exited).toBe(0);
      const status = JSON.parse(await readFile(join(directory, "status.json"), "utf8")) as {
        exitCode: number | null;
      };
      expect(status.exitCode).toBe(0);
    }));

  it("preserves an astral character at an output frame boundary", () =>
    withRunner(async ({ renderedOutput, runCommand }) => {
      const expected = `${"a".repeat(16_383)}😀`;

      await runCommand(`printf '%s' '${expected}'`, { commandId: "astral-boundary" });

      const { rendered } = await renderedOutput("astral-boundary");

      expect(rendered).toBe(expected);
    }));
});

import type { AllParts, ViewPart } from "$lib/components/agents/parts/types";
import { describe, expect, it } from "vitest";
import { getCodingToolPart, getCommandOutput } from "$lib/components/agents/parts/codingActivity";
import { commandElapsedMs } from "$lib/components/agents/parts/commandLabels";
import { harnessTurnItems } from "./harnessCoverageFixtures";
import { normalizeHarnessItem } from "./harnessItems";

const TIMING = { "bash-1": { startedAt: 2000, finishedAt: 2750 } };

const OPTIONS = { live: true, toolTiming: TIMING };

const normalize = (...parts: unknown[]) =>
  parts.flatMap((part) => normalizeHarnessItem(part as AllParts, OPTIONS));

const previewOf = (part: unknown) => {
  const [item] = harnessTurnItems([{ type: "step-start" }, part]).items;

  return normalizeHarnessItem(item?.part as AllParts, OPTIONS);
};

const bash = (fields: Record<string, unknown>) => ({
  type: "tool-bash",
  toolCallId: "bash-1",
  state: "output-available",
  providerExecuted: true,
  input: { command: "pnpm test", description: "Run the tests" },
  ...fields,
});

const claudeOutput = (fields: Record<string, unknown>) => ({
  stdout: "",
  stderr: "",
  interrupted: false,
  isImage: false,
  noOutputExpected: false,
  ...fields,
});

const commandOf = (part: ViewPart | undefined) => {
  const codingPart = part === undefined ? undefined : getCodingToolPart(part);

  return codingPart === undefined ? undefined : getCommandOutput(codingPart);
};

describe("harness shell commands", () => {
  it.each([
    "gh pr checks 2221 --watch --interval 60",
    "gh run watch 123 --exit-status",
    "sleep 60; gh pr checks 2221",
  ])("uses the monitor UI for the foreground wait %s", (command) => {
    const [part] = normalize(bash({ input: { command }, state: "input-available" }));

    expect(part).toMatchObject({
      type: "harness-step",
      toolCallId: "bash-1",
      state: "input-available",
      step: { kind: "monitor", command },
    });
  });

  it("keeps explicitly backgrounded watches on their existing lifecycle", () => {
    const [part] = normalize(
      bash({
        input: { command: "gh pr checks 2221 --watch", run_in_background: true },
        state: "input-available",
      }),
    );

    expect(part).toMatchObject({ type: "harness-step", step: { kind: "backgroundCommand" } });
  });

  it("preserves saved output and failure for a completed watch without a task row", () => {
    const [part] = normalize(
      bash({
        input: { command: "gh pr checks 2221 --watch" },
        output: { status: "failed", exitCode: 1, output: "typecheck failed" },
      }),
    );

    expect(commandOf(part)).toMatchObject({
      command: "gh pr checks 2221 --watch",
      status: "failed",
      exitCode: 1,
      output: "typecheck failed",
    });
  });

  it("joins Claude's stdout and stderr into one finished command", () => {
    const [part] = normalize(bash({ output: claudeOutput({ stdout: "ok", stderr: "warn" }) }));

    expect(part).toMatchObject({
      type: "tool-RunCommand",
      state: "output-available",
      input: { command: "pnpm test", description: "Run the tests" },
    });
    expect(commandOf(part)).toStrictEqual({
      commandId: "bash-1",
      command: "pnpm test",
      status: "completed",
      startedAt: new Date(2000).toISOString(),
      finishedAt: new Date(2750).toISOString(),
      exitCode: 0,
      output: "ok\nwarn",
      detached: true,
    });
  });

  it("finishes the command from its preview without the streams the detail holds", () => {
    const [part] = previewOf(bash({ output: claudeOutput({ stdout: "ok", stderr: "warn" }) }));

    expect(commandOf(part)).toStrictEqual({
      commandId: "bash-1",
      command: "pnpm test",
      status: "completed",
      startedAt: new Date(2000).toISOString(),
      finishedAt: new Date(2750).toISOString(),
      exitCode: 0,
      detached: true,
    });
  });

  it("keeps Codex's status, exit code and the unwrapped command in the preview", () => {
    const [part] = previewOf(
      bash({
        input: { command: "/bin/bash -lc 'exit 3'" },
        output: { exitCode: 3, output: "boom", status: "failed" },
      }),
    );

    expect(commandOf(part)).toMatchObject({ command: "exit 3", status: "failed", exitCode: 3 });
    expect(commandOf(part)).not.toHaveProperty("output");
  });

  it("leaves the duration out when the command has a start but no finish", () => {
    const [part] = normalizeHarnessItem(
      bash({ output: claudeOutput({ stdout: "ok" }) }) as unknown as AllParts,
      { live: true, toolTiming: { "bash-1": { startedAt: 2000 } } },
    );
    const output = commandOf(part);

    expect(output).toMatchObject({ status: "completed", output: "ok" });
    expect(output?.startedAt).toBe(new Date(0).toISOString());
    expect(output && commandElapsedMs({ output, nowMs: 90_000 })).toBeUndefined();
  });

  it("shows an interrupted command as stopped", () => {
    const [part] = normalize(
      bash({ output: claudeOutput({ interrupted: true, stdout: "partial" }) }),
    );

    expect(commandOf(part)).toMatchObject({ status: "cancelled", output: "partial" });
    expect(commandOf(part)).not.toHaveProperty("exitCode");
  });

  it("leaves out output that is an image", () => {
    const [part] = normalize(bash({ output: claudeOutput({ isImage: true, stdout: "iVBORw0" }) }));

    expect(commandOf(part)).not.toHaveProperty("output");
  });

  it("turns Claude's failed command into a failed command with its exit code", () => {
    const [part] = normalize(
      bash({ state: "output-error", errorText: "Exit code 2\nerror: no tests found" }),
    );

    expect(part).not.toHaveProperty("errorText");
    expect(commandOf(part)).toMatchObject({
      status: "failed",
      exitCode: 2,
      output: "Exit code 2\nerror: no tests found",
      detached: true,
    });
  });

  it("keeps Codex's status and exit code", () => {
    const [part] = normalize(
      bash({
        input: { command: "/bin/bash -lc 'exit 3'" },
        output: { exitCode: 3, output: "", status: "failed" },
      }),
    );

    expect(commandOf(part)).toMatchObject({ command: "exit 3", status: "failed", exitCode: 3 });
  });

  it("shows a command that is still running without an output", () => {
    const [part] = normalize(bash({ state: "input-available" }));

    expect(part).toStrictEqual({
      type: "tool-RunCommand",
      toolCallId: "bash-1",
      state: "input-available",
      input: { command: "pnpm test", description: "Run the tests" },
    });
  });

  it("makes a background command a step, not a command row", () => {
    const [part] = normalize(
      bash({
        input: { command: "pnpm dev", description: "Start the server", run_in_background: true },
        output: claudeOutput({ backgroundTaskId: "task-9" }),
      }),
    );

    expect(part).toStrictEqual({
      type: "harness-step",
      toolCallId: "bash-1",
      toolName: "bash",
      state: "output-available",
      step: {
        kind: "backgroundCommand",
        command: "pnpm dev",
        description: "Start the server",
        taskId: "task-9",
      },
      startedAt: 2000,
      finishedAt: 2750,
    });
  });

  it("makes a background command a step from its preview", () => {
    const [part] = previewOf(
      bash({
        input: { command: "pnpm dev", description: "Start the server", run_in_background: true },
        output: claudeOutput({ backgroundTaskId: "task-9" }),
      }),
    );

    expect(part).toMatchObject({
      type: "harness-step",
      hasDetail: true,
      step: { kind: "backgroundCommand", command: "pnpm dev", taskId: "task-9" },
    });
  });

  it("makes a command whose result names a background task a background step", () => {
    const [part] = normalize(
      bash({
        input: { command: "pnpm dev", description: "Start the server" },
        output: claudeOutput({ backgroundTaskId: "task-9" }),
      }),
    );

    expect(part).toMatchObject({
      type: "harness-step",
      step: { kind: "backgroundCommand", command: "pnpm dev", taskId: "task-9" },
    });
  });

  it("reads the bare exit code and stdout the adapter sends without a tool result", () => {
    const [passed] = normalize(bash({ output: { exitCode: 0, stdout: "ok" } }));
    const [failed] = normalize(bash({ output: { exitCode: 1, stdout: "1 failed" } }));

    expect(commandOf(passed)).toMatchObject({ status: "completed", exitCode: 0, output: "ok" });
    expect(commandOf(failed)).toMatchObject({ status: "failed", exitCode: 1, output: "1 failed" });
  });

  it("falls back to a generic step when a finished command has no readable result", () => {
    const [part] = normalize(bash({ output: { unexpected: true } }));

    expect(part).toMatchObject({
      type: "harness-step",
      step: { kind: "tool", name: "bash", output: { unexpected: true } },
    });
  });
});

describe("harness command text", () => {
  const commandText = (command: string) =>
    commandOf(normalize(bash({ input: { command }, state: "output-error", errorText: "" }))[0])
      ?.command;

  it("unwraps Codex's login shell and restores quoted quotes", () => {
    expect(commandText("/bin/bash -lc 'rg beta .'")).toBe("rg beta .");
    expect(commandText(`/bin/zsh -lc 'echo '\\''hi'\\'''`)).toBe("echo 'hi'");
  });

  it("unwraps a double-quoted login shell and its escapes", () => {
    expect(commandText(`/bin/bash -lc "pnpm test --filter retry"`)).toBe(
      "pnpm test --filter retry",
    );
    expect(commandText(`/bin/bash -lc "echo \\"hi\\" \\$HOME"`)).toBe(`echo "hi" $HOME`);
  });

  it("leaves any other command alone", () => {
    expect(commandText("ls -la")).toBe("ls -la");
    expect(commandText("/bin/bash -c 'ls'")).toBe("/bin/bash -c 'ls'");
  });
});

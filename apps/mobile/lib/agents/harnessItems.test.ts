/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import type { HarnessStepPart, HarnessView } from "./types";
import { Option } from "effect";
import { codingActivity } from "./codingLabels";
import { harnessView, isHarnessConversation } from "./harnessItems";
import { harnessStepActivity } from "./harnessStepLabels";

jest.mock("@reintersect/effect/schema", () => ({
  HARNESS_MODEL_PROVIDER: { claudeCode: "AnthropicClaudeCode", codex: "OpenAICodex" },
}));

const PLAN = "## Add jitter\n\n1. Read `retry.ts`.";

const harness = (type: string, fields: Record<string, unknown>) => ({
  type,
  state: "output-available",
  providerExecuted: true,
  ...fields,
});

const LIVE = { live: true };

const ENDED = { live: false };

const viewOf = (raw: unknown, options = LIVE) => Option.getOrThrow(harnessView(raw, options));

const stepOf = (raw: unknown, options = LIVE): HarnessStepPart => {
  const view: HarnessView = viewOf(raw, options);

  if (view.kind !== "step") throw new Error(`expected a step, got ${view.kind}`);
  return view.part;
};

const labelOf = (raw: unknown, options = LIVE) => harnessStepActivity(stepOf(raw, options)).label;

const codingLabelOf = (raw: unknown, options = LIVE) => {
  const view = viewOf(raw, options);

  if (view.kind !== "coding") throw new Error(`expected a coding part, got ${view.kind}`);
  return codingActivity(view.part)?.label;
};

describe("harness chain items", () => {
  it.each(["gh pr checks 42 --watch", "gh run watch 123", "sleep 30"])(
    "normalizes an active foreground wait to a monitor: %s",
    (command) => {
      expect(
        stepOf(
          harness("tool-bash", {
            toolCallId: "watch",
            state: "input-available",
            input: { command, description: "Wait for CI" },
          }),
        ).step,
      ).toEqual({ kind: "monitor", command, description: "Wait for CI" });
    },
  );

  it.each([{ run_in_background: true }, { output: { backgroundTaskId: "background-1" } }])(
    "keeps background watches on background command rows",
    ({ run_in_background, output }) => {
      expect(
        stepOf(
          harness("tool-bash", {
            toolCallId: "background-watch",
            state: "input-available",
            input: { command: "gh pr checks 42 --watch", run_in_background },
            output,
          }),
        ).step.kind,
      ).toBe("backgroundCommand");
    },
  );

  it.each([
    { command: "pnpm test", state: "input-available" },
    { command: "gh pr checks 42 --watch", state: "input-streaming" },
    { command: "gh pr checks 42 --watch", state: "approval-requested" },
    { command: "gh pr checks 42 --watch", state: "output-error" },
    { command: "gh pr checks 42 --watch", state: "input-available", stopped: true },
  ])("keeps non-waiting or stopped commands as coding rows", ({ command, ...fields }) => {
    expect(
      viewOf(
        harness("tool-bash", {
          toolCallId: "command",
          input: { command },
          ...fields,
        }),
      ),
    ).toMatchObject({ kind: "coding", part: { type: "tool-RunCommand" } });
  });

  it("keeps unfinished watches as stopped commands once the turn ends", () => {
    expect(
      viewOf(
        harness("tool-bash", {
          toolCallId: "stopped-watch",
          state: "input-available",
          input: { command: "gh pr checks 42 --watch" },
        }),
        ENDED,
      ),
    ).toMatchObject({
      kind: "coding",
      part: { type: "tool-RunCommand", state: "output-error", stopped: true },
    });
  });

  it.each([
    { status: "completed", exitCode: 0, output: "All checks passed" },
    { status: "failed", exitCode: 1, output: "A check failed" },
  ])("preserves stored output and exit code for $status watches", (output) => {
    const settled = harness("tool-bash", {
      toolCallId: "settled-watch",
      input: { command: "gh pr checks 42 --watch" },
      output,
    });

    expect(viewOf(settled)).toMatchObject({
      kind: "coding",
      part: { type: "tool-RunCommand", output },
    });
    expect(viewOf(settled, ENDED)).toEqual(viewOf(settled));
  });

  it("only treats Claude Code and Codex conversations as harness transcripts", () => {
    expect(isHarnessConversation("claudeCode")).toBe(true);
    expect(isHarnessConversation("codex")).toBe(true);
    expect(isHarnessConversation("reintersect")).toBe(false);
  });

  it("labels subagents with their description", () => {
    const running = harness("tool-Agent", {
      toolCallId: "toolu_agent",
      state: "input-available",
      input: { description: "Audit the retry callers", prompt: "Find every caller." },
    });

    expect(labelOf(running)).toBe("Running a subagent to audit the retry callers…");
    expect(
      labelOf({
        ...running,
        state: "output-available",
        output: [{ type: "text", text: "Three callers." }],
      }),
    ).toBe("Ran a subagent to audit the retry callers.");
    expect(
      stepOf({ ...running, state: "output-available", output: "Three callers." }).step,
    ).toMatchObject({
      kind: "subagent",
      prompt: "Find every caller.",
      result: "Three callers.",
    });
  });

  it("says a background subagent started rather than ran", () => {
    const launched = harness("tool-Agent", {
      toolCallId: "toolu_bg",
      input: { description: "Watch the build", run_in_background: true },
      output: { status: "async_launched", agentId: "a1" },
    });

    expect(labelOf(launched)).toBe("Started a background subagent to watch the build.");
  });

  it("turns a background command into its own step and a foreground one into a command", () => {
    const background = harness("tool-bash", {
      toolCallId: "toolu_dev",
      input: { command: "pnpm dev", description: "Start the dev server", run_in_background: true },
      output: { stdout: "", stderr: "", interrupted: false, backgroundTaskId: "b7k2" },
    });
    const foreground = harness("tool-bash", {
      toolCallId: "toolu_test",
      input: { command: "pnpm test" },
      output: { stdout: "12 passed", stderr: "", interrupted: false },
    });

    expect(labelOf(background)).toBe("Started pnpm dev in the background.");
    expect(codingLabelOf(foreground)).toBe("Ran pnpm test.");
  });

  it("labels web pages, plans, skills and monitors like the web", () => {
    expect(
      labelOf(
        harness("tool-WebFetch", {
          toolCallId: "fetch",
          input: { url: "https://svelte.dev/docs/svelte/$effect", prompt: "When?" },
          output: { result: "When state changes." },
        }),
      ),
    ).toBe("Read svelte.dev/docs/svelte/$effect.");
    expect(
      labelOf(
        harness("tool-ExitPlanMode", { toolCallId: "plan", input: { plan: PLAN }, output: {} }),
      ),
    ).toBe("Proposed a plan.");
    expect(
      labelOf(
        harness("tool-Skill", {
          toolCallId: "skill",
          input: { skill: "frontend-design" },
          output: { success: true },
        }),
      ),
    ).toBe("Used the frontend-design skill.");
    expect(
      labelOf(
        harness("tool-Monitor", {
          toolCallId: "monitor",
          input: { command: "tail -f logs/dev.log", description: "dev server errors" },
          output: { taskId: "m3" },
        }),
      ),
    ).toBe("Started watching tail -f logs/dev.log.");
  });

  it("names the server of an MCP tool", () => {
    const mcp = {
      type: "dynamic-tool",
      toolName: "mcp__linear__list_issues",
      toolCallId: "toolu_mcp",
      state: "output-available",
      providerExecuted: true,
      input: { team: "REI" },
      output: { issues: [] },
    };

    expect(labelOf(mcp)).toBe("Used list_issues from linear.");
  });

  it("maps file reads, searches and edits onto coding rows", () => {
    expect(
      codingLabelOf(
        harness("tool-read", {
          toolCallId: "read",
          input: { file_path: "src/lib/retry.ts" },
          output: { type: "text", file: { filePath: "src/lib/retry.ts" } },
        }),
      ),
    ).toBe("Read src/lib/retry.ts.");
    expect(
      codingLabelOf(
        harness("tool-grep", { toolCallId: "grep", input: { pattern: "backoff" }, output: {} }),
      ),
    ).toBe("Searched files for “backoff”.");

    const edit = viewOf(
      harness("tool-edit", {
        toolCallId: "edit",
        input: { file_path: "src/lib/retry.ts", old_string: "3", new_string: "5" },
        output: {
          filePath: "src/lib/retry.ts",
          structuredPatch: [
            { oldStart: 4, oldLines: 1, newStart: 4, newLines: 1, lines: ["-3", "+5"] },
          ],
        },
      }),
    );

    expect(edit).toMatchObject({
      kind: "coding",
      part: {
        type: "tool-EditFile",
        output: { changes: [{ path: "src/lib/retry.ts", additions: 1, deletions: 1 }] },
      },
    });
  });

  it("hides quiet tools and marks unfinished steps stopped once the turn ends", () => {
    expect(
      Option.getOrUndefined(
        harnessView(
          harness("tool-TaskCreate", { toolCallId: "task", input: {}, output: {} }),
          LIVE,
        ),
      ),
    ).toEqual({ kind: "hidden" });

    const pending = harness("tool-Agent", {
      toolCallId: "toolu_stop",
      state: "input-available",
      input: { description: "Audit the retry callers" },
    });

    expect(labelOf(pending, ENDED)).toBe("Stopped a subagent to audit the retry callers.");
  });

  it("leaves native tools alone", () => {
    expect(
      Option.isNone(
        harnessView(
          { type: "tool-SearchReintersect", toolCallId: "s", state: "output-available" },
          LIVE,
        ),
      ),
    ).toBe(true);
  });
});

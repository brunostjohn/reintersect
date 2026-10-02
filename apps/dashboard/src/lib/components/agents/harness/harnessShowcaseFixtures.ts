import type { CodingToolPart, CodingToolState } from "$lib/components/agents/parts/codingActivity";
import type { AllParts, ViewPart } from "$lib/components/agents/parts/types";
import type {
  HarnessBackgroundCommandStep,
  HarnessStep,
  HarnessStepPart,
  HarnessSubagentStep,
  HarnessToolStep,
  HarnessToolTimings,
} from "./types";
import {
  HARNESS_CLAUDE_ACTIVITY_PARTS,
  HARNESS_CLAUDE_TURN_PARTS,
  HARNESS_CODEX_TURN_PARTS,
} from "@reintersect/database/agentFixtures";
import { Array, Option } from "effect";
import { getCodingToolPart } from "$lib/components/agents/parts/codingActivity";
import { harnessChain } from "./harnessCoverageFixtures";
import { normalizeHarnessItem } from "./harnessItems";

interface StepOptions {
  readonly state?: CodingToolState;
  readonly errorText?: string;
}

export interface StepFixture<Step extends HarnessStep> {
  readonly part: HarnessStepPart;
  readonly step: Step;
}

export interface CodingFixture {
  readonly label: string;
  readonly note: string;
  readonly part: CodingToolPart;
}

const TURN_STARTED_AT = Date.parse("2026-09-30T16:40:00.000Z");

const timed = (toolCallId: string, offsetMs: number, durationMs: number) => ({
  [toolCallId]: {
    startedAt: TURN_STARTED_AT + offsetMs,
    finishedAt: TURN_STARTED_AT + offsetMs + durationMs,
  },
});

const CLAUDE_TIMING: HarnessToolTimings = {
  ...timed("toolu_013x2sWyGEwsCfyZdUY3kSMi", 0, 400),
  ...timed("toolu_01AjCxn4T1cuTyqrQ4xUbwrn", 900, 200),
  ...timed("toolu_013pt3Hpez8bUkn9bRvTdx2p", 1400, 2300),
  ...timed("toolu_01P9h37w8s1BaccKDMY23VqD", 4100, 300),
  ...timed("toolu_01As46UsAjSoVvp66SFAzzvr", 4800, 900),
  ...timed("toolu_01MvxevFiVvjsNQ4okTBb77w", 6100, 1100),
  ...timed("toolu_01J5HmMZhwN3F7FgjxQ8Q1Wj", 7800, 150),
  ...timed("toolu_01F29zprcFtGYnUJZHkSZbuD", 8000, 300),
  ...timed("toolu_01KTAGM8ZRqWjYTyVGSXHR96", 9400, 100),
  ...timed("toolu_failing_test", 10_000, 3200),
};

const CODEX_TIMING: HarnessToolTimings = {
  ...timed("call_IxSBTSgu1txCrap3EQk41p8k", 500, 300),
  ...timed("call_UCFqoCirCikrdvlkgARlGRCy", 1100, 1400),
  ...timed("call_0KOKqCSzdcsZu4ThmvMuoHMH", 3900, 600),
};

const normalize = (parts: ReadonlyArray<unknown>, toolTiming: HarnessToolTimings) =>
  Array.flatMap(parts, (part) =>
    normalizeHarnessItem(part as AllParts, { live: true, toolTiming }),
  );

const toolCallIdOf = (part: ViewPart) => ("toolCallId" in part ? part.toolCallId : undefined);

const codingPartFor = (parts: ReadonlyArray<ViewPart>, toolCallId: string) =>
  Option.getOrThrow(
    Array.findFirst(parts, (part) =>
      toolCallIdOf(part) === toolCallId
        ? Option.fromNullable(getCodingToolPart(part))
        : Option.none(),
    ),
  );

const stepPartFor = (parts: ReadonlyArray<ViewPart>, toolCallId: string) =>
  Option.getOrThrow(
    Array.findFirst(parts, (part) =>
      part.type === "harness-step" && part.toolCallId === toolCallId
        ? Option.some(part)
        : Option.none(),
    ),
  );

const stepFixture = <Step extends HarnessStep>(
  toolCallId: string,
  step: Step,
  { state = "output-available", errorText }: StepOptions = {},
): StepFixture<Step> => ({
  part: {
    type: "harness-step",
    toolCallId,
    toolName: toolCallId,
    state,
    step,
    ...(errorText === undefined ? {} : { errorText }),
  },
  step,
});

const fromPart = <Step extends HarnessStep>(part: HarnessStepPart, step: Step) => ({ part, step });

export const CLAUDE_CODE_TURN = harnessChain(
  [...HARNESS_CLAUDE_TURN_PARTS, ...HARNESS_CLAUDE_ACTIVITY_PARTS],
  { live: true, toolTiming: CLAUDE_TIMING },
);

export const CODEX_TURN = harnessChain(HARNESS_CODEX_TURN_PARTS, {
  live: true,
  toolTiming: CODEX_TIMING,
});

const backgroundSubagentPart = stepPartFor(CLAUDE_CODE_TURN, "toolu_01F29zprcFtGYnUJZHkSZbuD");

const backgroundCommandPart = stepPartFor(CLAUDE_CODE_TURN, "toolu_01J5HmMZhwN3F7FgjxQ8Q1Wj");

const LINEAR_ISSUE = {
  identifier: "REI-412",
  title: "Harness turns should read like our own chain of thought",
  state: "In Progress",
  assignee: "Bruno St John",
  labels: ["agents", "dashboard"],
  description:
    "Claude Code and Codex steps render with the same rows, icons and wording as the Reintersect agent, so nobody has to learn a second transcript.",
  comments: [
    { author: "Bruno St John", body: "Subagents first, then background commands." },
    { author: "Reintersect", body: "Web search reuses the existing sources row." },
  ],
  createdAt: "2026-09-28T09:12:00.000Z",
  updatedAt: "2026-09-30T16:41:22.000Z",
};

export const TOOL_STEPS = {
  running: stepFixture<HarnessToolStep>(
    "tool-running",
    {
      kind: "tool",
      name: "LSP",
      input: { operation: "findReferences", filePath: "src/lib/retry.ts", line: 4 },
      output: undefined,
    },
    { state: "input-available" },
  ),
  settled: stepFixture<HarnessToolStep>("tool-settled", {
    kind: "tool",
    name: "LSP",
    input: { operation: "findReferences", filePath: "src/lib/retry.ts", line: 4 },
    output:
      "Found 3 references to retry:\nsrc/lib/fetcher.ts:12\nsrc/lib/upload.ts:40\nsrc/lib/retry.test.ts:8",
  }),
  failed: stepFixture<HarnessToolStep>(
    "tool-failed",
    {
      kind: "tool",
      name: "EnterWorktree",
      input: { name: "retry-jitter" },
      output: undefined,
    },
    { state: "output-error", errorText: "fatal: 'retry-jitter' is already checked out" },
  ),
  mcp: stepFixture<HarnessToolStep>("tool-mcp", {
    kind: "tool",
    name: "get_issue",
    server: "linear",
    input: { id: "REI-412" },
    output: LINEAR_ISSUE,
  }),
  empty: stepFixture<HarnessToolStep>("tool-empty", {
    kind: "tool",
    name: "ExitWorktree",
    input: {},
    output: undefined,
  }),
};

const SUBAGENT_BRIEF = `Find every place the dashboard renders a command row.

1. List the components under \`agents/parts\` that import \`CommandActivity\`.
2. Note which of them poll \`/commands/:id/output\`.
3. Report file paths only, no code.`;

const SUBAGENT_RESULT = `Three components render command rows:

- \`CodingToolActivity.svelte\` for single commands.
- \`CommandGroupActivity.svelte\` for runs of settled commands.
- \`RepositorySetupActivity.svelte\` for setup steps, which never poll.

Only \`CommandActivity.svelte\` itself polls the output route, and only while its row is open.
The group row delegates to it, so the polling rule lives in one place.

Nothing else in \`agents/parts\` fetches command output.`;

export const SUBAGENT_STEPS = {
  running: stepFixture<HarnessSubagentStep>(
    "agent-running",
    {
      kind: "subagent",
      description: "Map the command rows",
      subagentType: "Explore",
      prompt: SUBAGENT_BRIEF,
      background: false,
    },
    { state: "input-available" },
  ),
  settled: stepFixture<HarnessSubagentStep>("agent-settled", {
    kind: "subagent",
    description: "Map the command rows",
    subagentType: "Explore",
    prompt: SUBAGENT_BRIEF,
    result: SUBAGENT_RESULT,
    background: false,
    agentId: "a621105fc80f33c9a",
  }),
  background: fromPart(backgroundSubagentPart, backgroundSubagentPart.step as HarnessSubagentStep),
  failed: stepFixture<HarnessSubagentStep>(
    "agent-failed",
    {
      kind: "subagent",
      description: "Map the command rows",
      prompt: SUBAGENT_BRIEF,
      background: false,
    },
    {
      state: "output-error",
      errorText: "Subagent stopped: the model returned an overloaded error.",
    },
  ),
  undescribed: stepFixture<HarnessSubagentStep>(
    "agent-undescribed",
    { kind: "subagent", background: false },
    { state: "input-available" },
  ),
};

export const BACKGROUND_COMMAND_STEPS = {
  running: stepFixture<HarnessBackgroundCommandStep>(
    "command-running",
    {
      kind: "backgroundCommand",
      command: "pnpm dev --port 5173",
      description: "Start the dev server",
    },
    { state: "input-available" },
  ),
  settled: fromPart(
    backgroundCommandPart,
    backgroundCommandPart.step as HarnessBackgroundCommandStep,
  ),
  failed: stepFixture<HarnessBackgroundCommandStep>(
    "command-failed",
    {
      kind: "backgroundCommand",
      command: "pnpm dev --port 5173",
      description: "Start the dev server",
    },
    { state: "output-error", errorText: "spawn /bin/bash ENOENT" },
  ),
};

const CODEX_MULTI_FILE_PATCH = `*** Begin Patch
*** Update File: src/lib/greeting.ts
@@
-export const GREETING = "Hello";
+export const GREETING = "Hello, friend!";
*** Add File: src/lib/farewell.ts
+export const FAREWELL = "Goodbye.";
+
+export const WAVE = "See you soon.";
*** Delete File: src/lib/legacy.ts
*** End Patch
`;

const extraParts = normalize(
  [
    {
      type: "tool-edit",
      toolCallId: "toolu_snippet_edit",
      state: "output-available",
      providerExecuted: true,
      input: {
        file_path: "src/lib/retry.ts",
        old_string: "const retries = 3;",
        new_string: "const retries = 5;\nconst backoffMs = 250;",
      },
      output: "The file src/lib/retry.ts has been updated.",
    },
    {
      type: "tool-apply_patch",
      toolCallId: "call_multi_file_patch",
      state: "output-available",
      providerExecuted: true,
      input: CODEX_MULTI_FILE_PATCH,
      output:
        "Exit code: 0\nWall time: 0 seconds\nOutput:\nSuccess. Updated the following files:\nM src/lib/greeting.ts\nA src/lib/farewell.ts\nD src/lib/legacy.ts\n",
    },
    {
      type: "dynamic-tool",
      toolName: "fileChange",
      toolCallId: "harness-file-change-readme",
      state: "output-available",
      providerExecuted: true,
      input: { event: "modify", path: "README.md" },
      output: { event: "modify", path: "README.md" },
    },
    {
      type: "tool-bash",
      toolCallId: "toolu_failing_test",
      state: "output-error",
      providerExecuted: true,
      input: { command: "pnpm test --filter greeting", description: "Run the greeting tests" },
      errorText:
        "Exit code 1\n FAIL  src/lib/greeting.test.ts\n  ✕ greets with a comma (4 ms)\n\nTests: 1 failed, 3 passed, 4 total",
    },
  ],
  CLAUDE_TIMING,
);

export const HARNESS_CODING_FIXTURES: ReadonlyArray<CodingFixture> = [
  {
    label: "Claude Code write",
    note: "A new file from Write, with the whole file as its diff.",
    part: codingPartFor(CLAUDE_CODE_TURN, "toolu_013x2sWyGEwsCfyZdUY3kSMi"),
  },
  {
    label: "Claude Code edit",
    note: "Edit with the structured patch the CLI returned, numbered from the real file.",
    part: codingPartFor(CLAUDE_CODE_TURN, "toolu_01P9h37w8s1BaccKDMY23VqD"),
  },
  {
    label: "Claude Code edit, snippet only",
    note: "Edit without a structured patch: the replaced text, without line numbers.",
    part: codingPartFor(extraParts, "toolu_snippet_edit"),
  },
  {
    label: "Codex apply_patch, several files",
    note: "One patch that edits, adds and deletes a file.",
    part: codingPartFor(extraParts, "call_multi_file_patch"),
  },
  {
    label: "Codex file change, path only",
    note: "A file change event with no patch behind it: no diff to open.",
    part: codingPartFor(extraParts, "harness-file-change-readme"),
  },
  {
    label: "Detached command, success",
    note: "A Claude Code shell command. Its output is saved on the part, so nothing is fetched.",
    part: codingPartFor(CLAUDE_CODE_TURN, "toolu_013pt3Hpez8bUkn9bRvTdx2p"),
  },
  {
    label: "Detached command, non-zero exit",
    note: "The shell exited with code 1.",
    part: codingPartFor(extraParts, "toolu_failing_test"),
  },
  {
    label: "Detached command, untimed",
    note: "A Codex shell command with no recorded timing: the duration is left out.",
    part: codingPartFor(
      harnessChain(HARNESS_CODEX_TURN_PARTS, { live: true }),
      "call_UCFqoCirCikrdvlkgARlGRCy",
    ),
  },
];

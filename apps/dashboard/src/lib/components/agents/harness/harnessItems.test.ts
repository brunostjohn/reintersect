import type { TranscriptPart } from "@reintersect/database/agentTranscript";
import type {
  AllParts,
  ChainPart,
  ViewChainPart,
  ViewPart,
} from "$lib/components/agents/parts/types";
import type { HarnessChainItemsOptions, HarnessItemOptions, HarnessStepPart } from "./types";
import {
  HARNESS_CLAUDE_ACTIVITY_PARTS,
  HARNESS_CLAUDE_TURN_PARTS,
  HARNESS_CODEX_TURN_PARTS,
} from "@reintersect/database/agentFixtures";
import { describe, expect, it } from "vitest";
import {
  getChainHarnessStepCount,
  getChainQuestionCount,
  getChainToolSlugs,
} from "$lib/components/agents/messages/chainFacts";
import { groupCodingChainParts } from "$lib/components/agents/parts/chainGroups";
import { getChainPartActivity } from "$lib/components/agents/parts/chainPartActivity";
import {
  getCodingToolPart,
  getFileChangeOutput,
} from "$lib/components/agents/parts/codingActivity";
import { getCodingActivityLabel } from "$lib/components/agents/parts/codingLabels";
import {
  CLAUDE_MAPPED_RAW,
  CLAUDE_QUIET_RAW,
  CODEX_READS_RAW,
  harnessChain,
  harnessTurnItems,
  STOPPED_RAW,
} from "./harnessCoverageFixtures";
import {
  harnessChainItems,
  isHarnessConversation,
  normalizeHarnessItem,
  projectHarnessDetail,
} from "./harnessItems";

const LIVE: HarnessItemOptions = { live: true };

const ENDED: HarnessItemOptions = { live: false };

const previewChain = (parts: ReadonlyArray<unknown>, options = LIVE) =>
  harnessChainItems(harnessTurnItems(parts).items, options).map(({ part }) => part);

const fullChain = (parts: ReadonlyArray<unknown>, options = LIVE) => harnessChain(parts, options);

const SOURCES = [
  ["full parts", fullChain],
  ["previews", previewChain],
] as const;

const toolCallIdOf = (part: ViewPart) => ("toolCallId" in part ? part.toolCallId : undefined);

const partFor = (parts: ReadonlyArray<ViewPart>, toolCallId: string) =>
  parts.find((part) => toolCallIdOf(part) === toolCallId);

const outputOf = (part: ViewPart | undefined) =>
  part === undefined ? undefined : getCodingToolPart(part)?.output;

const changesOf = (part: ViewPart | undefined) => {
  const codingPart = part === undefined ? undefined : getCodingToolPart(part);

  return codingPart === undefined ? undefined : getFileChangeOutput(codingPart)?.changes;
};

const stepOf = (part: ViewPart | undefined) => (part as HarnessStepPart | undefined)?.step;

const fixturePart = (toolCallId: string) =>
  HARNESS_CLAUDE_TURN_PARTS.find((part) => "toolCallId" in part && part.toolCallId === toolCallId);

const UNAME_CALL = "toolu_013pt3Hpez8bUkn9bRvTdx2p";

const labelOf = (part: ViewPart | undefined) => {
  if (part === undefined) return;

  const codingPart = getCodingToolPart(part);

  return codingPart === undefined
    ? getChainPartActivity(part as ViewChainPart)?.label
    : getCodingActivityLabel(codingPart);
};

const groupedShape = (parts: ReadonlyArray<ViewChainPart>) =>
  groupCodingChainParts(parts.map((part, partIndex) => ({ part, partIndex }))).map((item) =>
    item.kind === "part" ? item.part.type : `${item.kind}:${item.parts.length}`,
  );

describe("a captured Claude Code turn", () => {
  const timing = { [UNAME_CALL]: { startedAt: 1000, finishedAt: 3500 } };

  it.each(SOURCES)("maps every visible harness tool onto our rows from %s", (_source, chain) => {
    expect(chain(HARNESS_CLAUDE_TURN_PARTS).map(({ type }) => type)).toStrictEqual([
      "tool-WriteFile",
      "reasoning",
      "tool-ReadFile",
      "tool-RunCommand",
      "tool-EditFile",
      "reasoning",
      "tool-SearchFiles",
    ]);
  });

  it("shows the written file with its content as the added lines", () => {
    const write = partFor(fullChain(HARNESS_CLAUDE_TURN_PARTS), "toolu_013x2sWyGEwsCfyZdUY3kSMi");

    expect(write).toMatchObject({
      type: "tool-WriteFile",
      state: "output-available",
      input: { path: "spike-notes.md" },
    });
    expect(outputOf(write)).toStrictEqual({
      changes: [
        {
          path: "spike-notes.md",
          status: "created",
          patch: [
            "diff --git a/spike-notes.md b/spike-notes.md",
            "--- /dev/null",
            "+++ b/spike-notes.md",
            "@@ -0,0 +1,1 @@",
            "+alpha",
          ].join("\n"),
          binary: false,
          additions: 1,
          deletions: 0,
        },
      ],
      summary: "+1 -0",
    });
  });

  it("shows the write's preview with the line counts and no patch", () => {
    const write = partFor(
      previewChain(HARNESS_CLAUDE_TURN_PARTS),
      "toolu_013x2sWyGEwsCfyZdUY3kSMi",
    );

    expect(outputOf(write)).toStrictEqual({
      changes: [
        {
          path: "spike-notes.md",
          status: "created",
          binary: false,
          additions: 1,
          deletions: 0,
          hasHunks: true,
        },
      ],
      summary: "+1 -0",
    });
  });

  it("builds the edit's diff from the real hunk positions", () => {
    const edit = partFor(fullChain(HARNESS_CLAUDE_TURN_PARTS), "toolu_01P9h37w8s1BaccKDMY23VqD");

    expect(edit).toMatchObject({ type: "tool-EditFile", input: { path: "spike-notes.md" } });
    expect(changesOf(edit)).toStrictEqual([
      {
        path: "spike-notes.md",
        status: "modified",
        patch: [
          "diff --git a/spike-notes.md b/spike-notes.md",
          "--- a/spike-notes.md",
          "+++ b/spike-notes.md",
          "@@ -1,1 +1,1 @@",
          "-alpha",
          "+beta",
        ].join("\n"),
        binary: false,
        additions: 1,
        deletions: 1,
      },
    ]);
  });

  it("runs the shell command as a finished command with its output and timing", () => {
    const output = outputOf(
      partFor(
        fullChain(HARNESS_CLAUDE_TURN_PARTS, { live: true, toolTiming: timing }),
        "toolu_013pt3Hpez8bUkn9bRvTdx2p",
      ),
    );

    expect(output).toMatchObject({
      commandId: "toolu_013pt3Hpez8bUkn9bRvTdx2p",
      command: "uname -a && ls -la",
      status: "completed",
      exitCode: 0,
      startedAt: new Date(1000).toISOString(),
      finishedAt: new Date(3500).toISOString(),
      detached: true,
    });
    expect((output as { output: string }).output).toMatch(/^Linux /u);
  });

  it("runs the shell command from its preview without the output the detail holds", () => {
    const output = outputOf(
      partFor(
        previewChain(HARNESS_CLAUDE_TURN_PARTS, { live: true, toolTiming: timing }),
        "toolu_013pt3Hpez8bUkn9bRvTdx2p",
      ),
    );

    expect(output).toStrictEqual({
      commandId: "toolu_013pt3Hpez8bUkn9bRvTdx2p",
      command: "uname -a && ls -la",
      status: "completed",
      exitCode: 0,
      startedAt: new Date(1000).toISOString(),
      finishedAt: new Date(3500).toISOString(),
      detached: true,
    });
  });

  it.each(SOURCES)(
    "reads the grep it ran through the shell as a file search from %s",
    (_s, chain) => {
      expect(
        partFor(chain(HARNESS_CLAUDE_TURN_PARTS), "toolu_01MvxevFiVvjsNQ4okTBb77w"),
      ).toMatchObject({
        type: "tool-SearchFiles",
        state: "output-available",
        input: { query: "beta", path: "." },
      });
    },
  );
});

describe("a captured Codex turn", () => {
  it.each(SOURCES)("shows each patch once from %s", (_source, chain) => {
    expect(chain(HARNESS_CODEX_TURN_PARTS).map(({ type }) => type)).toStrictEqual([
      "reasoning",
      "tool-CreateFile",
      "tool-ReadFile",
      "tool-RunCommand",
      "tool-EditFile",
      "tool-SearchFiles",
    ]);
  });

  it("parses the added file and the snippet update out of the patch envelopes", () => {
    const chain = fullChain(HARNESS_CODEX_TURN_PARTS);

    expect(outputOf(partFor(chain, "call_vUzycYw5S3FtFBttI9EcQMjG"))).toMatchObject({
      changes: [{ path: "spike-notes.md", status: "created", additions: 1, deletions: 0 }],
    });
    expect(outputOf(partFor(chain, "call_oV7NI13rvL7YpT7EJjzB5FeG"))).toMatchObject({
      changes: [
        {
          path: "spike-notes.md",
          status: "modified",
          additions: 1,
          deletions: 1,
          snippet: true,
        },
      ],
      summary: "+1 -1",
    });
  });

  it("counts a patch's lines from its preview and leaves the snippet to the detail", () => {
    const update = partFor(previewChain(HARNESS_CODEX_TURN_PARTS), "call_oV7NI13rvL7YpT7EJjzB5FeG");

    expect(outputOf(update)).toStrictEqual({
      changes: [
        {
          path: "spike-notes.md",
          status: "modified",
          binary: false,
          additions: 1,
          deletions: 1,
          hasHunks: true,
        },
      ],
      summary: "+1 -1",
    });
  });

  it.each(SOURCES)("unwraps the login shell from %s", (_source, chain) => {
    expect(
      outputOf(partFor(chain(HARNESS_CODEX_TURN_PARTS), "call_UCFqoCirCikrdvlkgARlGRCy")),
    ).toMatchObject({
      commandId: "call_UCFqoCirCikrdvlkgARlGRCy",
      command: "uname -a && ls -la",
      status: "completed",
      startedAt: new Date(0).toISOString(),
      finishedAt: new Date(0).toISOString(),
      exitCode: 0,
      detached: true,
    });
  });

  it.each(SOURCES)("reads Codex's cat and rg as a read and a search from %s", (_source, chain) => {
    const parts = chain(HARNESS_CODEX_TURN_PARTS);

    expect(partFor(parts, "call_IxSBTSgu1txCrap3EQk41p8k")).toMatchObject({
      type: "tool-ReadFile",
      state: "output-available",
      input: { path: "spike-notes.md" },
    });
    expect(partFor(parts, "call_0KOKqCSzdcsZu4ThmvMuoHMH")).toMatchObject({
      type: "tool-SearchFiles",
      input: { query: "beta", path: "." },
    });
  });
});

describe("captured Claude Code activity", () => {
  it.each(SOURCES)("makes the background shell a step that names its task from %s", (_s, chain) => {
    expect(
      stepOf(partFor(chain(HARNESS_CLAUDE_ACTIVITY_PARTS), "toolu_01J5HmMZhwN3F7FgjxQ8Q1Wj")),
    ).toStrictEqual({
      kind: "backgroundCommand",
      command: "for i in 1 2 3 4 5 6 7 8; do echo tick $i; sleep 5; done",
      description: "Run background tick loop",
      taskId: "b92sw9t6q",
    });
  });

  it("makes the Agent call a background subagent step with its brief", () => {
    expect(
      partFor(fullChain(HARNESS_CLAUDE_ACTIVITY_PARTS), "toolu_01F29zprcFtGYnUJZHkSZbuD"),
    ).toStrictEqual({
      type: "harness-step",
      toolCallId: "toolu_01F29zprcFtGYnUJZHkSZbuD",
      toolName: "Agent",
      state: "output-available",
      step: {
        kind: "subagent",
        description: "List files in cwd",
        subagentType: "general-purpose",
        prompt:
          "List the files in the current directory (/reintersect/sandbox) and report how many there are.",
        result: undefined,
        background: true,
        agentId: "a621105fc80f33c9a",
      },
    });
  });

  it("builds the subagent step from its preview and leaves the brief to the detail", () => {
    expect(
      partFor(previewChain(HARNESS_CLAUDE_ACTIVITY_PARTS), "toolu_01F29zprcFtGYnUJZHkSZbuD"),
    ).toStrictEqual({
      type: "harness-step",
      toolCallId: "toolu_01F29zprcFtGYnUJZHkSZbuD",
      toolName: "Agent",
      state: "output-available",
      hasDetail: true,
      step: {
        kind: "subagent",
        description: "List files in cwd",
        subagentType: "general-purpose",
        prompt: undefined,
        result: undefined,
        background: true,
        agentId: "a621105fc80f33c9a",
      },
    });
  });

  it("leaves the read of the background task's output file to the fold", () => {
    expect(fullChain(HARNESS_CLAUDE_ACTIVITY_PARTS).map(toolCallIdOf)).toStrictEqual([
      "toolu_01J5HmMZhwN3F7FgjxQ8Q1Wj",
      "toolu_01F29zprcFtGYnUJZHkSZbuD",
    ]);
  });
});

describe("quiet bookkeeping after the fold", () => {
  const chain = fullChain(CLAUDE_QUIET_RAW);

  it("keeps the tool search, polls, plan mode and resource listings out", () => {
    expect(chain.map(toolCallIdOf)).toStrictEqual([
      "toolu_todo_1",
      "toolu_read_1",
      "toolu_read_2",
      "toolu_todo_2",
      "toolu_read_3",
      "toolu_dev_1",
      "toolu_edit_1",
      "toolu_edit_2",
    ]);
  });

  it("keeps reads, edits and todo rows grouped across the hidden rows", () => {
    expect(groupedShape(chain)).toStrictEqual([
      "tool-TodoWrite",
      "reads:3",
      "tool-TodoWrite",
      "harness-step",
      "mutations:2",
    ]);
  });

  it("leaves the chain facts alone", () => {
    const indexed = chain.map((part, partIndex) => ({ part, partIndex }));

    expect(getChainToolSlugs(indexed)).toStrictEqual([]);
    expect(getChainQuestionCount(indexed)).toBe(0);
    expect(getChainHarnessStepCount(indexed, "subagent")).toBe(0);
    expect(getChainHarnessStepCount(indexed, "backgroundCommand")).toBe(1);
  });
});

describe.each(SOURCES)("Claude Code tools mapped onto our steps from %s", (_source, chain) => {
  const parts = chain(CLAUDE_MAPPED_RAW);

  it("reads a fetched page as a web page step", () => {
    expect(stepOf(partFor(parts, "toolu_fetch_1"))).toMatchObject({
      kind: "webPage",
      url: "https://svelte.dev/docs/svelte/$effect",
      prompt: "When does an effect re-run, and how do I stop it tracking a value?",
    });
    expect(labelOf(partFor(parts, "toolu_fetch_1"))).toBe("Read svelte.dev/docs/svelte/$effect.");
  });

  it("names the skill, the plan and the monitored command", () => {
    expect(labelOf(partFor(parts, "toolu_skill_1"))).toBe("Used the frontend-design skill.");
    expect(labelOf(partFor(parts, "toolu_exit_plan"))).toBe("Proposed a plan.");
    expect(labelOf(partFor(parts, "toolu_monitor_1"))).toBe(
      "Started watching tail -f logs/dev.log.",
    );
  });

  it("edits a notebook as a file edit with the inserted cell as added lines", () => {
    const part = partFor(parts, "toolu_notebook_1");

    expect(part).toMatchObject({
      type: "tool-EditFile",
      input: { path: "analysis/retries.ipynb" },
    });
    expect(changesOf(part)).toMatchObject([
      { path: "analysis/retries.ipynb", status: "modified", additions: 2, deletions: 0 },
    ]);
  });

  it("turns Claude's task list into the todo step", () => {
    expect(partFor(parts, "toolu_tasks_1")?.type).toBe("tool-TodoWrite");
    expect(labelOf(partFor(parts, "toolu_tasks_1"))).toBe("Updated the todos. 1 of 3 done.");
  });
});

describe("the web page step's detail", () => {
  it("keeps the fetched summary on the full part only", () => {
    expect(stepOf(partFor(fullChain(CLAUDE_MAPPED_RAW), "toolu_fetch_1"))).toMatchObject({
      summary: expect.stringContaining("untrack"),
    });
    expect(stepOf(partFor(previewChain(CLAUDE_MAPPED_RAW), "toolu_fetch_1"))).toMatchObject({
      summary: undefined,
    });
  });
});

describe.each(SOURCES)("Codex reads and plans from %s", (_source, chain) => {
  const parts = chain(CODEX_READS_RAW);

  it("renders update_plan as the todo step", () => {
    expect(partFor(parts, "call_plan_1")).toMatchObject({
      type: "tool-TodoWrite",
      input: {
        todos: [
          { content: "Read the retry helper", status: "in_progress" },
          { content: "Add jitter", status: "pending" },
          { content: "Run the tests", status: "pending" },
        ],
      },
    });
    expect(labelOf(partFor(parts, "call_plan_2"))).toBe("Updated the todos. 2 of 3 done.");
  });

  it("reads sed, nl and a double-quoted login shell as file reads", () => {
    expect(partFor(parts, "call_sed_1")).toMatchObject({
      type: "tool-ReadFile",
      input: { path: "src/lib/retry.ts" },
    });
    expect(partFor(parts, "call_nl_1")).toMatchObject({
      type: "tool-ReadFile",
      input: { path: "src/lib/retry.test.ts" },
    });
  });

  it("prefers the actions Codex reported and treats a miss as a finished search", () => {
    expect(partFor(parts, "call_rg_1")).toMatchObject({
      type: "tool-SearchFiles",
      input: { query: "backoff", path: "src" },
    });
    expect(partFor(parts, "call_rg_2")).toMatchObject({
      type: "tool-SearchFiles",
      state: "output-available",
      input: { query: "jitter", path: "src" },
    });
  });

  it("keeps real commands and a read that writes a file as commands", () => {
    expect(partFor(parts, "call_test_1")?.type).toBe("tool-RunCommand");
    expect(partFor(parts, "call_copy_1")).toMatchObject({
      type: "tool-RunCommand",
      input: { command: "cat src/lib/retry.ts > /tmp/retry.ts" },
    });
  });

  it("groups the reads and the searches like our own", () => {
    expect(groupedShape(parts)).toStrictEqual([
      "tool-TodoWrite",
      "reads:2",
      "exploration:3",
      "tool-EditFile",
      "tool-TodoWrite",
      "commands:2",
    ]);
  });
});

describe("shell reads", () => {
  const bash = (toolCallId: string, input: Record<string, unknown>) => ({
    type: "tool-bash",
    toolCallId,
    state: "output-available",
    providerExecuted: true,
    input,
    output: { exitCode: 0, output: "", status: "completed" },
  });

  const twoFiles = bash("two-files", {
    command: "cat a.ts b.ts",
    commandActions: [
      { type: "read", command: "cat a.ts", name: "a.ts", path: "a.ts" },
      { type: "read", command: "cat b.ts", name: "b.ts", path: null },
    ],
  });

  it.each(SOURCES)(
    "splits a command that reads two files into two keyed rows from %s",
    (_s, chain) => {
      expect(chain([{ type: "step-start" }, twoFiles])).toMatchObject([
        { type: "tool-ReadFile", toolCallId: "two-files", input: { path: "a.ts" } },
        { type: "tool-ReadFile", toolCallId: "two-files:1", input: { path: "b.ts" } },
      ]);
    },
  );

  it("keys split rows by their shared part index and their own call", () => {
    const { items } = harnessTurnItems([{ type: "step-start" }, twoFiles]);

    expect(
      harnessChainItems(items, LIVE).map(({ partIndex, key }) => [partIndex, key]),
    ).toStrictEqual([
      [1, "1:two-files"],
      [1, "1:two-files:1"],
    ]);
  });

  it.each(SOURCES)("runs a read too long to preview as a command from %s", (_s, chain) => {
    const command = `cat ${"a".repeat(600)}.ts`;

    expect(
      chain([{ type: "step-start" }, bash("long-read", { command })]).map(({ type }) => type),
    ).toStrictEqual(["tool-RunCommand"]);
  });

  it.each(SOURCES)("keeps a failed read and an unknown action as commands from %s", (_s, chain) => {
    const parts = chain([
      { type: "step-start" },
      {
        ...bash("missing-file", { command: "/bin/bash -lc 'cat missing.ts'" }),
        output: { exitCode: 1, output: "cat: missing.ts: No such file", status: "failed" },
      },
      bash("unknown-action", {
        command: "/bin/bash -lc 'cat a.ts'",
        commandActions: [{ type: "unknown", command: "cat a.ts" }],
      }),
    ]);

    expect(parts.map(({ type }) => type)).toStrictEqual(["tool-RunCommand", "tool-RunCommand"]);
  });
});

describe.each(SOURCES)("tools left running on a turn that ended, from %s", (_source, chain) => {
  const live = chain(STOPPED_RAW, LIVE);
  const ended = chain(STOPPED_RAW, ENDED);

  it("still reads as running while the turn is live", () => {
    expect(labelOf(partFor(live, "toolu_stop_read"))).toBe("Reading src/lib/retry.ts…");
    expect(labelOf(partFor(live, "toolu_stop_agent"))).toBe(
      "Running a subagent to audit the retry callers…",
    );
  });

  it.each([
    ["toolu_stop_read", "Stopped reading src/lib/retry.ts."],
    ["toolu_stop_edit", "Stopped editing src/lib/retry.ts."],
    ["toolu_stop_agent", "Stopped a subagent to audit the retry callers."],
    ["toolu_stop_fetch", "Stopped reading svelte.dev/docs/svelte/$effect."],
    ["toolu_stop_lsp", "Stopped using LSP."],
  ])("reads %s as stopped", (toolCallId, label) => {
    expect(labelOf(partFor(ended, toolCallId))).toBe(label);
    expect(partFor(ended, toolCallId)).toMatchObject({ state: "output-error", stopped: true });
  });

  it("stops a shell command with our interrupted wording", () => {
    expect(partFor(ended, "toolu_stop_bash")).toMatchObject({
      type: "tool-RunCommand",
      state: "output-available",
      output: { command: "pnpm test --filter retry", status: "cancelled" },
    });
  });
});

describe("stopping", () => {
  it("stops a Codex search with the search's own wording", () => {
    const [part] = normalizeHarnessItem(
      {
        type: "tool-bash",
        toolCallId: "call_stuck_rg",
        state: "input-available",
        providerExecuted: true,
        input: { command: "/bin/bash -lc 'rg -n retry src'" },
      } as unknown as AllParts,
      ENDED,
    );

    expect(labelOf(part)).toBe("Stopped searching files for “retry”.");
  });

  it("never stops our own tools or a question waiting for an answer", () => {
    const parts = [
      { type: "tool-multiChoice", toolCallId: "ask-1", state: "input-available", input: {} },
      { type: "tool-ReadFile", toolCallId: "ours-1", state: "input-available", input: {} },
    ] as unknown as AllParts[];

    expect(parts.flatMap((part) => normalizeHarnessItem(part, ENDED))).toStrictEqual(parts);
  });

  it("keeps a stopped read out of the read group", () => {
    const read = (toolCallId: string, state = "output-available") => ({
      type: "tool-read",
      toolCallId,
      state,
      providerExecuted: true,
      input: { file_path: `${toolCallId}.ts` },
      output: {},
    });
    const parts = fullChain(
      [{ type: "step-start" }, read("a"), read("b"), read("c", "input-available")],
      ENDED,
    );

    expect(groupedShape(parts)).toStrictEqual(["reads:2", "tool-ReadFile"]);
  });
});

describe("normalizeHarnessItem identity", () => {
  it("returns our own parts as they are, including ones the chain keeps hidden", () => {
    const parts = [
      { type: "reasoning", text: "Next.", state: "done" },
      {
        type: "tool-OpenRepository",
        toolCallId: "open-1",
        state: "output-available",
        input: { repositoryId: "repository-1" },
        output: { repositoryId: "repository-1", fullName: "reintersect/reintersect" },
      },
      { type: "tool-multiChoice", toolCallId: "ask-1", state: "input-available", input: {} },
      {
        type: "tool-TodoWrite",
        toolCallId: "todo-1",
        state: "output-available",
        input: { todos: [] },
        output: {},
        providerExecuted: true,
      },
      { type: "tool-Remember", toolCallId: "remember-1", state: "output-available" },
    ] as unknown as AllParts[];

    parts.forEach((part) => {
      const [normalized, ...rest] = normalizeHarnessItem(part, LIVE);

      expect(normalized).toBe(part);
      expect(rest).toStrictEqual([]);
    });
  });

  it("reuses a settled part across ticks and rebuilds it when its timing lands", () => {
    const source = fixturePart(UNAME_CALL) as unknown as AllParts;
    const [first] = normalizeHarnessItem(source, LIVE);
    const [second] = normalizeHarnessItem(source, LIVE);
    const [timed] = normalizeHarnessItem(source, {
      live: true,
      toolTiming: { [UNAME_CALL]: { startedAt: 10, finishedAt: 20 } },
    });

    expect(second).toBe(first);
    expect(timed).not.toBe(first);
    expect(outputOf(timed)).toMatchObject({ finishedAt: new Date(20).toISOString() });
  });

  it("rebuilds a part that is still running on every tick", () => {
    const running = {
      type: "tool-read",
      toolCallId: "read-1",
      state: "input-available",
      input: { file_path: "a.md" },
    } as unknown as AllParts;
    const [first] = normalizeHarnessItem(running, LIVE);
    const [second] = normalizeHarnessItem(running, LIVE);

    expect(second).not.toBe(first);
    expect(second).toStrictEqual(first);
  });
});

describe("harnessChainItems", () => {
  it("prefers the full part a live turn holds over the preview", () => {
    const { items, fullParts } = harnessTurnItems(HARNESS_CLAUDE_TURN_PARTS);
    const writeOf = (options: HarnessChainItemsOptions) =>
      harnessChainItems(items, options).find(
        ({ part }) => toolCallIdOf(part) === "toolu_013x2sWyGEwsCfyZdUY3kSMi",
      )?.part;

    expect(changesOf(writeOf({ ...LIVE, fullParts }))?.[0]).toHaveProperty("patch");
    expect(changesOf(writeOf(LIVE))?.[0]).toHaveProperty("hasHunks", true);
  });

  it("passes our own items through with their part index as the key", () => {
    const reasoning = { type: "reasoning", text: "Next.", state: "done" } as ChainPart;

    expect(harnessChainItems([{ part: reasoning, partIndex: 4 }], LIVE)).toStrictEqual([
      { part: reasoning, partIndex: 4, key: "4" },
    ]);
  });
});

describe("projectHarnessDetail", () => {
  const project = projectHarnessDetail(LIVE);

  it("projects a harness detail part onto its first canonical part", () => {
    const projected = project(fixturePart(UNAME_CALL) as TranscriptPart);

    expect(projected.type).toBe("tool-RunCommand");
    expect(getCodingToolPart(projected)?.output).toMatchObject({
      command: "uname -a && ls -la",
      output: expect.stringMatching(/^Linux /u),
    });
  });

  it("returns any other part as it is", () => {
    const reasoning = { type: "reasoning", text: "Next.", state: "done" } as TranscriptPart;
    const hidden = {
      type: "tool-TaskCreate",
      toolCallId: "task-create",
      state: "output-available",
      providerExecuted: true,
      input: { subject: "Add jitter" },
      output: { task: { id: "2" } },
    } as unknown as TranscriptPart;

    expect(project(reasoning)).toBe(reasoning);
    expect(project(hidden)).toBe(hidden);
  });
});

describe("isHarnessConversation", () => {
  it("is true for Claude Code and Codex only", () => {
    expect(isHarnessConversation("claudeCode")).toBe(true);
    expect(isHarnessConversation("codex")).toBe(true);
    expect(isHarnessConversation("reintersect")).toBe(false);
  });
});

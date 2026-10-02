import type { TranscriptItem, TranscriptPart } from "@reintersect/database/agentTranscript";
import type { AllParts, ViewPart } from "$lib/components/agents/parts/types";
import {
  HARNESS_CLAUDE_ACTIVITY_PARTS,
  HARNESS_CLAUDE_TURN_PARTS,
  HARNESS_CODEX_TURN_PARTS,
} from "@reintersect/database/agentFixtures";
import { foldAssistantTranscript, projectItemPreview } from "@reintersect/database/agentTranscript";
import { describe, expect, it } from "vitest";
import {
  getCodingToolPart,
  getFileChangeOutput,
} from "$lib/components/agents/parts/codingActivity";
import {
  CLAUDE_MAPPED_RAW,
  CLAUDE_QUIET_RAW,
  CODEX_READS_RAW,
  STOPPED_RAW,
} from "./harnessCoverageFixtures";
import { normalizeHarnessItem, projectHarnessDetail } from "./harnessItems";

const tool = (type: string, fields: Record<string, unknown>) => ({
  type,
  state: "output-available",
  providerExecuted: true,
  ...fields,
});

const MOVE_PATCH = [
  "*** Begin Patch",
  "*** Update File: src/old.ts",
  "*** Move to: src/new.ts",
  "@@",
  "-a",
  "+b",
  "*** Add File: src/added.ts",
  "+added",
  "*** Delete File: src/gone.ts",
  "*** End Patch",
  "",
].join("\n");

const EDGE_RAW = [
  { type: "step-start" },
  tool("tool-webSearch", {
    toolCallId: "search-1",
    input: { query: "svelte runes" },
    output: {
      query: "svelte runes",
      results: [{ content: [{ title: "Runes", url: "https://svelte.dev/docs/svelte/runes" }] }],
    },
  }),
  tool("tool-Task", {
    toolCallId: "task-1",
    input: { description: "Count files", prompt: "Count the files.", subagent_type: "Explore" },
    output: { status: "completed", content: [{ type: "text", text: "4 files." }] },
  }),
  tool("dynamic-tool", {
    toolName: "mcp__linear__get_issue",
    toolCallId: "mcp-1",
    input: { id: "REI-1" },
    output: { title: "Ship it" },
  }),
  tool("dynamic-tool", {
    toolName: "fileChange",
    toolCallId: "file-change-readme",
    input: { event: "modify", path: "README.md" },
    output: { event: "modify", path: "README.md" },
  }),
  tool("tool-apply_patch", {
    toolCallId: "patch-move",
    input: MOVE_PATCH,
    output: "Exit code: 0\nOutput:\nSuccess.\n",
  }),
  tool("tool-apply_patch", {
    toolCallId: "patch-delete",
    input: "*** Begin Patch\n*** Delete File: a.txt\n*** Delete File: b.txt\n*** End Patch\n",
    output: "Exit code: 0\nOutput:\nSuccess.\n",
  }),
  tool("tool-apply_patch", {
    toolCallId: "patch-failed",
    input: "*** Begin Patch\n*** Update File: a.txt\n@@\n-x\n+y\n*** End Patch\n",
    output: "Exit code: 1\nOutput:\nFailed to find expected lines",
  }),
  tool("tool-edit", {
    toolCallId: "edit-snippet",
    input: { file_path: "src/retry.ts", old_string: "3", new_string: "5\n6" },
    output: "The file src/retry.ts has been updated.",
  }),
  tool("tool-write", {
    toolCallId: "write-update",
    input: { file_path: "notes.md", content: "two\n" },
    output: {
      type: "update",
      filePath: "notes.md",
      content: "two\n",
      structuredPatch: [
        { oldStart: 1, oldLines: 1, newStart: 1, newLines: 1, lines: ["-one", "+two"] },
      ],
    },
  }),
  tool("tool-bash", {
    toolCallId: "bash-failed",
    state: "output-error",
    input: { command: "pnpm test", description: "Run the tests" },
    errorText: "Exit code 1\n1 failed",
  }),
  tool("tool-bash", {
    toolCallId: "bash-two-reads",
    input: {
      command: "/bin/bash -lc 'cat a.ts b.ts'",
      commandActions: [
        { type: "read", command: "cat a.ts", name: "a.ts", path: "a.ts" },
        { type: "read", command: "cat b.ts", name: "b.ts", path: "b.ts" },
      ],
    },
    output: { exitCode: 0, output: "", status: "completed" },
  }),
  tool("tool-bash", {
    toolCallId: "bash-long-read",
    input: { command: `cat ${"a".repeat(600)}.ts` },
    output: { exitCode: 0, output: "", status: "completed" },
  }),
];

const FIXTURES: ReadonlyArray<readonly [name: string, parts: ReadonlyArray<unknown>]> = [
  ["captured Claude Code turn", HARNESS_CLAUDE_TURN_PARTS],
  ["captured Codex turn", HARNESS_CODEX_TURN_PARTS],
  ["captured Claude Code activity", HARNESS_CLAUDE_ACTIVITY_PARTS],
  ["Claude Code bookkeeping", CLAUDE_QUIET_RAW],
  ["Claude Code tools on our rows", CLAUDE_MAPPED_RAW],
  ["Codex reads and plans", CODEX_READS_RAW],
  ["tools left running", STOPPED_RAW],
  ["edge cases", EDGE_RAW],
];

const identityOf = (part: ViewPart | undefined) => {
  if (part === undefined) return;

  const codingPart = getCodingToolPart(part);
  const changes = codingPart === undefined ? undefined : getFileChangeOutput(codingPart)?.changes;

  return {
    type: part.type,
    toolCallId: "toolCallId" in part ? part.toolCallId : undefined,
    step: part.type === "harness-step" ? part.step.kind : undefined,
    changes: changes?.map(({ path, status, previousPath }) => [path, status, previousPath]),
  };
};

const visibleItems = (parts: ReadonlyArray<unknown>) =>
  foldAssistantTranscript(parts as ReadonlyArray<TranscriptPart>).items.filter(
    ({ hidden }) => !hidden,
  );

const ITEMS = FIXTURES.flatMap(([name, parts]) =>
  visibleItems(parts).map((item) => [name, item.partIndex, item] as const),
);

const rawOf = (item: TranscriptItem) => item.displayPart ?? item.part;

describe.each([true, false])("preview and detail parity (live %s)", (live) => {
  it.each(ITEMS)("agrees on %s item %i", (_name, _partIndex, item) => {
    const fromPreview = normalizeHarnessItem(projectItemPreview(item) as AllParts, { live });
    const fromDetail = normalizeHarnessItem(rawOf(item) as AllParts, { live });
    const projected = projectHarnessDetail({ live })(rawOf(item));

    expect(fromPreview.length).toBeGreaterThan(0);
    expect(fromPreview.map(identityOf)).toStrictEqual(fromDetail.map(identityOf));
    expect(identityOf(projected as ViewPart)).toStrictEqual(identityOf(fromPreview[0]));
  });
});

describe("the parity fixtures", () => {
  it("cover every kind of row a harness turn produces", () => {
    const kinds = new Set(
      ITEMS.flatMap(([, , item]) =>
        normalizeHarnessItem(rawOf(item) as AllParts, { live: true }).map((part) =>
          part.type === "harness-step" ? `step:${part.step.kind}` : part.type,
        ),
      ),
    );

    expect([...kinds].sort()).toStrictEqual([
      "reasoning",
      "step:backgroundCommand",
      "step:monitor",
      "step:plan",
      "step:skill",
      "step:subagent",
      "step:tool",
      "step:webPage",
      "step:webSearch",
      "tool-CreateFile",
      "tool-DeleteFile",
      "tool-EditFile",
      "tool-ListFiles",
      "tool-ReadFile",
      "tool-RunCommand",
      "tool-SearchFiles",
      "tool-TodoWrite",
      "tool-WriteFile",
    ]);
  });
});

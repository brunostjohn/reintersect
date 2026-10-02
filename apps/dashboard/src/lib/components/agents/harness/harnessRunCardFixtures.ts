import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import type { PartActivity } from "$lib/components/agents/parts/activity";
import { Array, Option, pipe } from "effect";
import { getRunningLine } from "$lib/components/teams/postView/agentRuns/runActivity";
import { TODOS } from "./harnessCoverageFixtures";

export interface RunCardLabel {
  readonly tool: string;
  readonly activity: PartActivity | undefined;
}

const RUN_CARD_PARTS: ReadonlyArray<readonly [tool: string, part: Record<string, unknown>]> = [
  ["TodoWrite", { type: "tool-TodoWrite", input: { todos: TODOS } }],
  [
    "SetTodos",
    {
      type: "tool-SetTodos",
      input: { todos: TODOS.map(({ content, status }) => ({ title: content, status })) },
    },
  ],
  ["AddTodo", { type: "tool-AddTodo", input: { title: "Run the tests" } }],
  [
    "MarkTodoDone",
    {
      type: "tool-MarkTodoDone",
      input: { id: "a" },
      output: { todos: [{ id: "a", title: "Add jitter", status: "completed" }] },
    },
  ],
  [
    "UpdateTodoStatus",
    {
      type: "tool-UpdateTodoStatus",
      input: { id: "a", status: "in_progress" },
      output: { todos: [{ id: "a", title: "Run the tests", status: "in_progress" }] },
    },
  ],
  [
    "ViewAsset",
    {
      type: "tool-ViewAsset",
      input: { assetId: "asset-1" },
      output: { fileName: "retry-notes.pdf" },
    },
  ],
  [
    "FindInAsset",
    {
      type: "tool-FindInAsset",
      input: { assetId: "asset-1", query: "jitter" },
      output: { fileName: "retry-notes.pdf", results: [{}, {}] },
    },
  ],
  [
    "RenderAssetPage",
    {
      type: "tool-RenderAssetPage",
      input: { assetId: "asset-1", page: 3 },
      output: { fileName: "retry-notes.pdf", page: 3 },
    },
  ],
  [
    "ViewLink",
    {
      type: "tool-ViewLink",
      input: { url: "https://svelte.dev/docs/svelte/$effect" },
      output: { url: "https://svelte.dev/docs/svelte/$effect", title: "$effect • Svelte Docs" },
    },
  ],
  [
    "FindInLink",
    {
      type: "tool-FindInLink",
      input: { url: "https://svelte.dev/docs/svelte/$effect", query: "untrack" },
      output: { url: "https://svelte.dev/docs/svelte/$effect", title: "$effect • Svelte Docs" },
    },
  ],
  [
    "LookupEmoji",
    {
      type: "tool-LookupEmoji",
      input: { emojis: [":shipit:"] },
      output: { results: [{ name: "shipit" }] },
    },
  ],
  ["ListEmojis", { type: "tool-ListEmojis", input: {}, output: { results: [] } }],
];

const runCardMessage = (part: Record<string, unknown>) =>
  ({
    id: "assistant-run",
    role: "assistant",
    parts: [
      { type: "step-start" },
      { toolCallId: "run-card-1", state: "output-available", output: {}, ...part },
    ],
  }) as unknown as AgentUIMessage;

const RUN_CARD_ICON = { type: "dot" } as const;

export const RUN_CARD_LABELS: ReadonlyArray<RunCardLabel> = Array.map(
  RUN_CARD_PARTS,
  ([tool, part]) => ({
    tool,
    activity: pipe(
      Option.fromNullable(
        getRunningLine({
          message: runCardMessage(part),
          summary: undefined,
          conversationType: "reintersect",
          entries: [],
          metadataReady: true,
        }),
      ),
      Option.map((label): PartActivity => ({ icon: RUN_CARD_ICON, label })),
      Option.getOrUndefined,
    ),
  }),
);

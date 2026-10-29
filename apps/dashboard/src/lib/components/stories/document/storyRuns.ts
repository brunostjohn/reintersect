import type { StoryRunState } from "@reintersect/tiptap-svelte";
import type { StoryAgentRunRow } from "@reintersect/zero";
import { Array, Option, pipe } from "effect";

type StoryAgentRunState = StoryAgentRunRow["state"];

const RUN_STATES: Readonly<Record<StoryAgentRunState, StoryRunState>> = {
  queued: "queued",
  gathering: "writing",
  streaming: "writing",
  applied: "applied",
  empty: "failed",
  failed: "failed",
  undone: "undone",
  undoConflict: "applied",
  superseded: "applied",
};

const OPEN_RUN_STATES: ReadonlySet<StoryAgentRunState> = new Set([
  "queued",
  "gathering",
  "streaming",
]);

type StoryRunSource = Pick<StoryAgentRunRow, "id" | "state" | "promptBlockId">;

export const storyRunState = (state: StoryAgentRunState) => RUN_STATES[state];

export const hasOpenStoryRun = (runs: ReadonlyArray<StoryRunSource>, blockId: string) =>
  Array.some(runs, (run) => run.promptBlockId === blockId && OPEN_RUN_STATES.has(run.state));

export const latestStoryRun = (runs: ReadonlyArray<StoryRunSource>, blockId: string | null) =>
  pipe(
    Option.fromNullable(blockId),
    Option.flatMap((id) => Array.findLast(runs, (run) => run.promptBlockId === id)),
    Option.map((run) => ({ runId: run.id, state: storyRunState(run.state) })),
    Option.getOrUndefined,
  );

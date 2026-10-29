import type { StoryGate } from "@reintersect/effect/schema";
import type {
  StoryAgentOp,
  StoryOpResult,
  StoryRevertChange,
  StoryWriteOrigin,
  StoryWriteResult,
} from "@reintersect/story-doc";
import type { StoryNodeJson } from "@reintersect/tiptap/isomorphic/story/attrs";
import type { StoryAgentRunRecord } from "./types.ts";
import { revertWriteOp } from "@reintersect/story-doc";
import { STORY_NODE } from "@reintersect/tiptap/isomorphic/story/attrs";
import { Array, Effect, Option } from "effect";
import { StoryCollabClient } from "#stories/collab/client";
import { draftPrompt } from "./nodes.ts";

export type StoryAppliedOp = Extract<StoryOpResult, { readonly _tag: "applied" }>;

export interface RunOriginOptions {
  readonly run: StoryAgentRunRecord;
  readonly writeId: string;
  readonly passGate: StoryGate | null;
  readonly revisionId: string | null;
}

export const runOrigin = ({
  run,
  writeId,
  passGate,
  revisionId,
}: RunOriginOptions): StoryWriteOrigin => ({
  kind: "agent",
  writeId,
  passGate,
  revisionId,
  steerId: null,
  requestedByMemberId: run.memberId,
});

export interface WriteRunOpsOptions extends RunOriginOptions {
  readonly ops: Array.NonEmptyReadonlyArray<StoryAgentOp>;
  readonly durability: "applied" | "persisted";
}

export const writeRunOps = Effect.fn("stories.interactive.write")(function* ({
  ops,
  durability,
  ...origin
}: WriteRunOpsOptions) {
  const collab = yield* StoryCollabClient;

  return yield* collab.write({
    storyId: origin.run.storyId,
    request: { origin: runOrigin(origin), ops, durability },
  });
});

export const opResult = (result: StoryWriteResult, opIndex: number) =>
  Array.findFirst(result.results, (each) => each.opIndex === opIndex);

export const appliedOp = (result: StoryWriteResult, opIndex: number) =>
  Option.filter(
    opResult(result, opIndex),
    (each): each is StoryAppliedOp => each._tag === "applied",
  );

export const rejectionOf = (result: StoryWriteResult, opIndex: number) =>
  Option.flatMap(opResult(result, opIndex), (each) =>
    each._tag === "rejected" ? Option.some(each.reason) : Option.none(),
  );

const isPrompt = (node: StoryNodeJson) => node.type === STORY_NODE.agentPrompt;

const asDraft = (change: StoryRevertChange): StoryRevertChange =>
  change._tag === "reinsertBlock" && isPrompt(change.before)
    ? { ...change, before: draftPrompt(change.before) }
    : change;

export interface UndoChangesOptions {
  readonly writeId: string;
  readonly applied: ReadonlyArray<StoryAppliedOp>;
}

export const undoChangesOf = ({ writeId, applied }: UndoChangesOptions) =>
  Option.map(revertWriteOp({ writeId, results: applied }), ({ changes }) =>
    Array.map(changes, asDraft),
  );

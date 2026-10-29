import type { StoryGate } from "@reintersect/effect/schema";
import type { StoryRevertChange } from "@reintersect/story-doc";
import type {
  MessageRunSource,
  StoryMarkJson,
  StoryNodeJson,
} from "@reintersect/tiptap/isomorphic/story/attrs";
import type { StoryEvidenceRef } from "#stories/jobs/types";
import type { StoryEvidenceRefKind } from "#stories/purge/types";
import type { StoryRefCheck } from "./citedGates.ts";
import type { StoryRunUndoRecord } from "./revision.ts";
import { sourcesEvidenceRefs } from "@reintersect/story-doc";
import {
  GateMarkAttrsSchema,
  MessageRunAttrsSchema,
  STORY_GATE_MARK,
  STORY_NODE,
} from "@reintersect/tiptap/isomorphic/story/attrs";
import { Array, Effect, Match, Option, Schema } from "effect";
import { loadEditedStory } from "#stories/edits/story";
import { orphanedRefs } from "#stories/purge/live";
import { refsStillCovered } from "./citedGates.ts";

const PROVENANCE_MARK = "provenance";

const RUN_MESSAGE_KINDS = {
  circle: "chatMessage",
  dm: "dmMessage",
  agentChat: "agentMessage",
} as const satisfies Record<MessageRunSource["kind"], StoryEvidenceRefKind>;

const gateOf = (attrs: unknown) =>
  Option.map(Schema.decodeUnknownOption(GateMarkAttrsSchema)(attrs), ({ gate }) => gate);

const markGate = (marks: ReadonlyArray<StoryMarkJson>) =>
  Array.findFirst(marks, (mark) =>
    mark.type === STORY_GATE_MARK ? gateOf(mark.attrs) : Option.none(),
  );

const runRefs = (attrs: unknown) =>
  Option.match(Schema.decodeUnknownOption(MessageRunAttrsSchema)(attrs), {
    onNone: () => Array.empty<StoryEvidenceRef>(),
    onSome: ({ source, messageIds }): ReadonlyArray<StoryEvidenceRef> => [
      ...(source.kind === "agentChat"
        ? [{ kind: "agentChat" as const, id: source.conversationId }]
        : []),
      ...Array.map(messageIds, (id) => ({ kind: RUN_MESSAGE_KINDS[source.kind], id })),
    ],
  });

const nodeRefs = (node: StoryNodeJson) =>
  Match.value(node.type).pipe(
    Match.withReturnType<ReadonlyArray<StoryEvidenceRef>>(),
    Match.when(STORY_NODE.messageRun, () => runRefs(node.attrs)),
    Match.when(STORY_NODE.chart, () => sourcesEvidenceRefs(node.attrs?.sources)),
    Match.orElse(() => []),
  );

const markRefs = (marks: ReadonlyArray<StoryMarkJson>) =>
  Array.flatMap(marks, (mark) =>
    mark.type === PROVENANCE_MARK ? sourcesEvidenceRefs(mark.attrs?.sources) : [],
  );

const restoredChecks = (
  node: StoryNodeJson,
  gate: StoryGate | null,
): ReadonlyArray<StoryRefCheck> => {
  const own =
    node.type === STORY_NODE.privateSection
      ? Option.getOrElse(gateOf(node.attrs), () => gate)
      : gate;
  const marks = node.marks ?? [];
  const readers = Option.getOrElse(markGate(marks), () => own);

  return [
    ...Array.map([...nodeRefs(node), ...markRefs(marks)], (ref) => ({ ref, readers })),
    ...Array.flatMap(node.content ?? [], (child) => restoredChecks(child, own)),
  ];
};

const changeChecks = (change: StoryRevertChange) =>
  Match.value(change).pipe(
    Match.withReturnType<ReadonlyArray<StoryRefCheck>>(),
    Match.tag("restoreBlock", ({ before, gate }) => restoredChecks(before, gate)),
    Match.tag("reinsertBlock", ({ before, gate }) => restoredChecks(before, gate)),
    Match.orElse(() => []),
  );

export interface RestoresOnlyCoveredOptions {
  readonly organizationId: string;
  readonly storyId: string;
  readonly records: ReadonlyArray<StoryRunUndoRecord>;
}

export const restoresOnlyCovered = Effect.fn("stories.interactive.restoresOnlyCovered")(function* ({
  organizationId,
  storyId,
  records,
}: RestoresOnlyCoveredOptions) {
  const checks = Array.flatMap(records, ({ changes }) => Array.flatMap(changes, changeChecks));

  if (!Array.isNonEmptyReadonlyArray(checks)) return true;

  const orphaned = yield* orphanedRefs(Array.map(checks, ({ ref }) => ref));
  const story = yield* loadEditedStory(storyId);

  yield* Effect.annotateCurrentSpan({
    "stories.interactive.restored_refs": checks.length,
    "stories.interactive.restored_orphans": orphaned.length,
  });

  if (Array.isNonEmptyReadonlyArray(orphaned)) return false;

  return yield* Option.match(story, {
    onNone: () => Effect.succeed(false),
    onSome: ({ audience }) => refsStillCovered({ organizationId, audience, checks }),
  });
});

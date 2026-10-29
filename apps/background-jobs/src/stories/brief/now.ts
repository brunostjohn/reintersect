import type { StoryReadResult } from "@reintersect/story-doc";
import type { StoryBriefNowLine, StoryBriefRead } from "./types.ts";
import { memberStoryGate, type StoryGate } from "@reintersect/effect/schema";
import {
  GateMarkAttrsSchema,
  STORY_GATE_MARK,
  STORY_NODE,
  type StoryNodeJson,
} from "@reintersect/tiptap/isomorphic/story/attrs";
import { Array, Effect, HashMap, Option, Order, pipe, Schema } from "effect";
import { StoryCollabClient } from "#stories/collab/client";
import { storyNodeSentences } from "#stories/write/blockText";
import { citationRefOf } from "#stories/write/nodes";
import { nodeBlockId } from "#stories/write/passRead";

const STORY_BRIEF_READ_CONCURRENCY = 4;

const GATE_PROBE = memberStoryGate("story-brief-gate-probe");

export const briefReadKey = ({ storyId, gates }: StoryBriefRead) =>
  `${storyId}|${Array.join(gates, ",")}`;

const leafGate = (leaf: StoryNodeJson) =>
  pipe(
    Array.findFirst(
      leaf.type === STORY_NODE.hiddenInline ? [] : (leaf.marks ?? []),
      (mark) => mark.type === STORY_GATE_MARK,
    ),
    Option.flatMap((mark) => Schema.decodeUnknownOption(GateMarkAttrsSchema)(mark.attrs)),
    Option.map(({ gate }) => gate),
  );

const leavesOf = (node: StoryNodeJson): ReadonlyArray<StoryNodeJson> =>
  node.content === undefined ? [node] : Array.flatMap(node.content, leavesOf);

const mapLeaves = (
  node: StoryNodeJson,
  map: (leaf: StoryNodeJson) => StoryNodeJson,
): StoryNodeJson =>
  node.content === undefined
    ? map(node)
    : { ...node, content: Array.map(node.content, (child) => mapLeaves(child, map)) };

const probeLeaf =
  (gate: StoryGate) =>
  (leaf: StoryNodeJson): StoryNodeJson => {
    const marks = Array.filter(leaf.marks ?? [], (mark) => mark.type !== STORY_GATE_MARK);

    return {
      ...leaf,
      marks: Option.contains(leafGate(leaf), gate)
        ? marks
        : [...marks, { type: STORY_GATE_MARK, attrs: { gate: GATE_PROBE } }],
    };
  };

const sentencesTouching = (node: StoryNodeJson, gate: StoryGate) =>
  Array.map(storyNodeSentences(mapLeaves(node, probeLeaf(gate))), (sentence) =>
    Option.isNone(sentence.gate),
  );

const nodeNowLines = (node: StoryNodeJson, blockGate: Option.Option<StoryGate>) => {
  const touching = Array.map(Array.dedupe(Array.filterMap(leavesOf(node), leafGate)), (gate) => ({
    gate,
    sentences: sentencesTouching(node, gate),
  }));

  return Array.filterMap(storyNodeSentences(node), ({ text, sources }, index) =>
    Option.liftPredicate(
      {
        text: text.trim(),
        refs: Array.filterMap(sources, citationRefOf),
        gates: pipe(
          [
            ...Option.toArray(blockGate),
            ...Array.filterMap(touching, ({ gate, sentences }) =>
              Option.liftPredicate(gate, () =>
                Option.getOrElse(Array.get(sentences, index), () => true),
              ),
            ),
          ],
          Array.dedupe,
          Array.sort(Order.string),
        ),
      } satisfies StoryBriefNowLine,
      (line) => line.text !== "",
    ),
  );
};

const nowLinesOf = (read: Pick<StoryReadResult, "doc" | "blocks">) => {
  const nowBlockGates = HashMap.fromIterable(
    Array.filterMap(read.blocks, ({ blockId, region, gate }) =>
      Option.liftPredicate([blockId, Option.fromNullable(gate)] as const, () => region === "now"),
    ),
  );

  return Array.flatMap(read.doc.content ?? [], (node) =>
    Option.match(
      Option.flatMap(nodeBlockId(node), (id) => HashMap.get(nowBlockGates, id)),
      {
        onNone: () => Array.empty<StoryBriefNowLine>(),
        onSome: (blockGate) => nodeNowLines(node, blockGate),
      },
    ),
  );
};

const readNowLines = Effect.fn("stories.brief.readNow")(function* (read: StoryBriefRead) {
  const collab = yield* StoryCollabClient;

  const { storyId } = read;
  const degraded = (reason: string) =>
    Effect.as(
      Effect.logWarning("Couldn't read a story's Now for the brief; using its status only", {
        storyId,
        reason,
      }),
      Array.empty<StoryBriefNowLine>(),
    );

  return yield* collab.read({ storyId, request: { gates: read.gates } }).pipe(
    Effect.map(nowLinesOf),
    Effect.catchTags({
      StoryCollabNotFoundError: () => Effect.succeed(Array.empty<StoryBriefNowLine>()),
      StoryCollabNotConfiguredError: () => degraded("notConfigured"),
      StoryCollabUnavailableError: ({ reason }) => degraded(reason),
      StoryCollabRejectedError: () => degraded("rejected"),
      StoryCollabDecodeError: () => degraded("decode"),
    }),
  );
});

export const readNowLinesOnce = Effect.fn("stories.brief.readNowOnce")(function* (
  reads: ReadonlyArray<StoryBriefRead>,
) {
  const unique = Array.dedupeWith(
    reads,
    (left, right) => briefReadKey(left) === briefReadKey(right),
  );

  const lines = yield* Effect.forEach(
    unique,
    (read) => Effect.map(readNowLines(read), (found) => [briefReadKey(read), found] as const),
    { concurrency: STORY_BRIEF_READ_CONCURRENCY },
  );

  yield* Effect.annotateCurrentSpan("stories.brief.reads", unique.length);

  return HashMap.fromIterable(lines);
});

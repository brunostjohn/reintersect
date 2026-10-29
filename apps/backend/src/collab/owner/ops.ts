import type { StoryGate } from "@reintersect/effect/schema";
import type {
  StoryAgentOp,
  StoryRevertChange,
  StoryWriteRequest,
  StoryWriteResult,
} from "@reintersect/story-doc";
import type { StoryNodeJson } from "@reintersect/tiptap/isomorphic/story/attrs";
import type { AbsorbSource } from "#collab/ownership/ownerRpc";
import { coversGate } from "@reintersect/background-jobs/stories/access";
import { PrismaService } from "@reintersect/database";
import { StoryAudience, StoryGateSchema } from "@reintersect/effect/schema";
import { STORY_GATE_MARK, STORY_NODE } from "@reintersect/tiptap/isomorphic/story/attrs";
import { Array, Effect, Match, Option, pipe, Schema } from "effect";
import { retiredCore, storyAbsorbedInto } from "#collab/ownership/absorbed";
import {
  type StoryLeakRefusedError,
  StoryNotFoundError,
  StoryOwnerUnavailableError,
  type StoryViewStaleError,
} from "#collab/types";

const COVERAGE_CONCURRENCY = 4;

type AbsorbStoryOp = Extract<StoryAgentOp, { readonly _tag: "absorbStory" }>;

type StoryRetireFailure =
  | StoryNotFoundError
  | StoryViewStaleError
  | StoryLeakRefusedError
  | StoryOwnerUnavailableError;

export type StorySourceRetirer = (
  storyId: string,
) => Effect.Effect<StoryNodeJson, StoryRetireFailure>;

const nodeGates = (node: StoryNodeJson): ReadonlyArray<unknown> => [
  ...(node.type === STORY_NODE.privateSection ? [node.attrs?.gate] : []),
  ...Array.map(
    Array.filter(node.marks ?? [], (mark) => mark.type === STORY_GATE_MARK),
    (mark) => mark.attrs?.gate,
  ),
  ...Array.flatMap(node.content ?? [], nodeGates),
];

const changeGates = (change: StoryRevertChange) =>
  Match.valueTags(change, {
    removeBlock: () => [],
    restoreBlock: ({ before, gate }) => [gate, ...nodeGates(before)],
    reinsertBlock: ({ before, gate }) => [gate, ...nodeGates(before)],
    returnBlock: ({ gate }) => [gate],
    restoreTitle: () => [],
  });

const opGates = (op: StoryAgentOp) =>
  Match.valueTags(op, {
    insertBlocks: ({ blocks, gate }) => [gate, ...Array.flatMap(blocks, nodeGates)],
    replaceBlock: ({ block }) => nodeGates(block),
    replaceSegments: ({ segments }) =>
      Array.flatMap(segments, (segment) => Array.flatMap(segment, nodeGates)),
    deleteBlock: () => [],
    moveBlock: () => [],
    insertInline: ({ content, gate }) => [gate, ...Array.flatMap(content, nodeGates)],
    setTitle: () => [],
    streamText: () => [],
    commitStream: ({ blocks }) => Array.flatMap(blocks, nodeGates),
    cancelStream: () => [],
    revertWrite: ({ changes }) => Array.flatMap(changes, changeGates),
    gateContent: ({ gate }) => [gate],
    ungateContent: ({ gate }) => [gate],
    absorbStory: ({ gate }) => [gate],
    initStory: ({ regions }) => Array.flatMap([...regions.now, ...regions.history], nodeGates),
    purgeEvidence: () => [],
  });

const isAbsorbStory = (op: StoryAgentOp): op is AbsorbStoryOp => op._tag === "absorbStory";

const absorbedFrom = (storyId: string, op: Option.Option<StoryAgentOp>) =>
  pipe(
    op,
    Option.filter(isAbsorbStory),
    Option.map(({ fromStoryId }) => fromStoryId),
    Option.filter((fromStoryId) => fromStoryId !== storyId),
  );

export const absorbSourceIds = (storyId: string, request: StoryWriteRequest) =>
  Array.dedupe(Array.filterMap(request.ops, (op) => absorbedFrom(storyId, Option.some(op))));

export const durableAbsorb = (request: StoryWriteRequest): StoryWriteRequest =>
  Array.some(request.ops, isAbsorbStory) ? { ...request, durability: "persisted" } : request;

interface AbsorbOutcomeOptions {
  readonly storyId: string;
  readonly request: StoryWriteRequest;
  readonly result: StoryWriteResult;
}

const appliedAbsorbs = ({ storyId, request, result }: AbsorbOutcomeOptions) =>
  Array.filterMap(result.results, (outcome) =>
    outcome._tag === "applied"
      ? absorbedFrom(storyId, Array.get(request.ops, outcome.opIndex))
      : Option.none(),
  );

export const unabsorbedSources = (options: AbsorbOutcomeOptions) =>
  Array.difference(absorbSourceIds(options.storyId, options.request), appliedAbsorbs(options));

interface SealSourceOptions {
  readonly intoStoryId: string;
  readonly sourceId: string;
  readonly retire: StorySourceRetirer;
}

const sealSource = ({ intoStoryId, sourceId, retire }: SealSourceOptions) =>
  retire(sourceId).pipe(
    Effect.asSome,
    Effect.catchTag("StoryNotFoundError", () =>
      Effect.flatMap(storyAbsorbedInto(sourceId), (absorbedInto) =>
        Option.exists(absorbedInto, (into) => into === intoStoryId)
          ? retiredCore(sourceId)
          : Effect.succeedNone,
      ),
    ),
    Effect.map(Option.map((doc: StoryNodeJson): AbsorbSource => ({ storyId: sourceId, doc }))),
  );

interface CoveredGatesOptions {
  readonly storyId: string;
  readonly passGate: StoryGate;
  readonly candidates: ReadonlyArray<unknown>;
}

const coveredGates = Effect.fn("collab.ops.coveredGates")(function* ({
  storyId,
  passGate,
  candidates,
}: CoveredGatesOptions) {
  const db = yield* PrismaService;

  const unavailable = () => new StoryOwnerUnavailableError({ storyId, reason: "unreachable" });
  const story = yield* db.story
    .findUnique({
      where: { id: storyId },
      select: { organizationId: true, doc: { select: { gates: { select: { gate: true } } } } },
    })
    .pipe(
      Effect.mapError(unavailable),
      Effect.flatMap((row) =>
        Option.match(Option.fromNullable(row), {
          onNone: () => Effect.fail(new StoryNotFoundError({ storyId })),
          onSome: Effect.succeed,
        }),
      ),
    );
  const stored = Option.match(Option.fromNullable(story.doc), {
    onNone: () => [],
    onSome: ({ gates }) => Array.map(gates, ({ gate }) => gate),
  });
  const unresolved = pipe(
    [...candidates, ...stored],
    Array.filterMap((value) => Schema.decodeUnknownOption(StoryGateSchema)(value)),
    Array.dedupe,
    Array.filter((gate) => gate !== passGate),
  );

  yield* Effect.annotateCurrentSpan({ storyId, gates: unresolved.length });

  return yield* Effect.filter(
    unresolved,
    (gate) =>
      coversGate({
        organizationId: story.organizationId,
        audience: StoryAudience.Gated({ gate }),
        gate: Option.some(passGate),
      }),
    { concurrency: COVERAGE_CONCURRENCY },
  ).pipe(Effect.mapError(unavailable));
});

interface PrepareWriteOptions {
  readonly storyId: string;
  readonly request: StoryWriteRequest;
  readonly retire: StorySourceRetirer;
}

export const prepareWrite = Effect.fn("collab.ops.prepareWrite")(function* ({
  storyId,
  request,
  retire,
}: PrepareWriteOptions) {
  const sealed = yield* Effect.forEach(absorbSourceIds(storyId, request), (sourceId) =>
    sealSource({ intoStoryId: storyId, sourceId, retire }),
  );
  const sources = Array.getSomes(sealed);
  const candidates = [
    ...Array.flatMap(request.ops, opGates),
    ...Array.flatMap(sources, ({ doc }) => nodeGates(doc)),
  ];

  const covered = yield* Option.match(Option.fromNullable(request.origin.passGate), {
    onNone: () => Effect.succeed(Array.empty<StoryGate>()),
    onSome: (passGate) => coveredGates({ storyId, passGate, candidates }),
  });

  yield* Effect.annotateCurrentSpan({
    storyId,
    ops: request.ops.length,
    sources: sources.length,
    coveredGates: covered.length,
  });

  return { coveredGates: covered, sources };
});

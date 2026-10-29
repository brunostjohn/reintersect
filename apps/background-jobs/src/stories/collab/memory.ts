import type { StoryGate } from "@reintersect/effect/schema";
import type {
  StoryBlockRegion,
  StoryReadBlock,
  StoryStreamState,
  StoryStreams,
  StoryWriteRequest,
} from "@reintersect/story-doc";
import type { Node } from "@tiptap/pm/model";
import type {
  StoryCollabMemorySeed,
  StoryCollabReadOptions,
  StoryCollabRecordedRequest,
  StoryCollabWriteOptions,
} from "#stories/collab/types";
import { StoryGateSchema } from "@reintersect/effect/schema";
import {
  applyWrite,
  blockHash,
  blockRegions,
  passesGate,
  project,
  StoryBlockIdSchema,
} from "@reintersect/story-doc";
import { STORY_BLOCK_ID_ATTR, STORY_NODE } from "@reintersect/tiptap/isomorphic/story/attrs";
import { Transform } from "@tiptap/pm/transform";
import { Array, Clock, Effect, HashMap, Layer, MutableRef, Option, Ref, Schema } from "effect";
import { StoryCollabClient } from "#stories/collab/client";
import { StoryCollabNotFoundError } from "#stories/collab/errors";
import {
  memoryProjectOptions,
  memorySignature,
  memoryStorySchema,
} from "#stories/collab/memorySchema";

interface MemoryStory {
  readonly core: Node;
  readonly streams: StoryStreams;
  readonly coreSeq: number;
}

interface BlockScope {
  readonly gate: StoryGate | null;
  readonly region: StoryBlockRegion;
  readonly passes: (gate: unknown) => boolean;
}

interface ApplyMemoryWriteOptions {
  readonly story: MemoryStory;
  readonly request: StoryWriteRequest;
  readonly stories: HashMap.HashMap<string, MemoryStory>;
  readonly now: number;
  readonly newBlockId: () => string;
}

const sectionGateOf = (node: Node) =>
  node.type.name === STORY_NODE.privateSection
    ? Schema.decodeUnknownOption(StoryGateSchema)(node.attrs.gate)
    : Option.none<StoryGate>();

const readBlocks = (node: Node, scope: BlockScope): ReadonlyArray<StoryReadBlock> => {
  if (node.type.name === STORY_NODE.privateSection && !scope.passes(node.attrs.gate)) return [];

  const gate = Option.getOrElse(sectionGateOf(node), () => scope.gate);
  const own = Option.map(
    Schema.decodeUnknownOption(StoryBlockIdSchema)(node.attrs[STORY_BLOCK_ID_ATTR]),
    (blockId) => ({
      blockId,
      hash: blockHash(node),
      gate,
      origin: null,
      region: scope.region,
    }),
  );

  return [
    ...Option.toArray(own),
    ...Array.flatMap(node.children, (child) => readBlocks(child, { ...scope, gate })),
  ];
};

const applyMemoryWrite = ({
  story,
  request,
  stories,
  now,
  newBlockId,
}: ApplyMemoryWriteOptions) => {
  const tr = new Transform(story.core);
  const { results, streams } = applyWrite(tr, request, {
    schema: memoryStorySchema(),
    isProtected: () => false,
    passGateCovers: (gate) => request.origin.passGate === null || gate === request.origin.passGate,
    newBlockId,
    now,
    streams: story.streams,
    absorbSource: (fromStoryId) =>
      Option.map(HashMap.get(stories, fromStoryId), ({ core }) => core),
  });
  const coreSeq = tr.docChanged ? story.coreSeq + 1 : story.coreSeq;

  return { story: { core: tr.doc, streams, coreSeq }, result: { coreSeq, results } };
};

export const makeStoryCollabClientMemory = Effect.gen(function* () {
  const stories = yield* Ref.make(HashMap.empty<string, MemoryStory>());
  const requests = yield* Ref.make<ReadonlyArray<StoryCollabRecordedRequest>>([]);

  const blockIds = MutableRef.make(0);
  const newBlockId = () => `memory${MutableRef.incrementAndGet(blockIds)}`;
  const record = (request: StoryCollabRecordedRequest) =>
    Ref.update(requests, Array.append(request));
  const notFound = (storyId: string) => Effect.fail(new StoryCollabNotFoundError({ storyId }));

  const seed = Effect.fn("stories.collab.memory.seed")(function* ({
    storyId,
    doc,
  }: StoryCollabMemorySeed) {
    const core = memoryStorySchema().nodeFromJSON(doc);

    core.check();

    yield* Ref.update(
      stories,
      HashMap.set<string, MemoryStory>(storyId, {
        core,
        streams: new Map<string, StoryStreamState>(),
        coreSeq: 0,
      }),
    );
  });

  const write = Effect.fn("stories.collab.memory.write")(function* ({
    storyId,
    request,
  }: StoryCollabWriteOptions) {
    const now = yield* Clock.currentTimeMillis;

    yield* record({ _tag: "write", storyId, request });

    const result = yield* Ref.modify(stories, (current) =>
      Option.match(HashMap.get(current, storyId), {
        onNone: () => [Option.none(), current] as const,
        onSome: (story) => {
          const applied = applyMemoryWrite({ story, request, stories: current, now, newBlockId });

          return [
            Option.some(applied.result),
            HashMap.set(current, storyId, applied.story),
          ] as const;
        },
      }),
    );

    return yield* Option.match(result, { onNone: () => notFound(storyId), onSome: Effect.succeed });
  });

  const read = Effect.fn("stories.collab.memory.read")(function* ({
    storyId,
    request,
  }: StoryCollabReadOptions) {
    yield* record({ _tag: "read", storyId, request });

    const story = yield* Effect.flatMap(Ref.get(stories), (current) =>
      Option.match(HashMap.get(current, storyId), {
        onNone: () => notFound(storyId),
        onSome: Effect.succeed,
      }),
    );
    const signature = Option.map(Option.fromNullable(request.gates), memorySignature);
    const doc = yield* Option.match(signature, {
      onNone: () => Effect.succeed(story.core),
      onSome: (each) =>
        Effect.map(
          Effect.orDie(project(story.core, memoryProjectOptions(each))),
          (view) => view.doc,
        ),
    });
    const passes = (gate: unknown) =>
      Option.match(signature, { onNone: () => true, onSome: (each) => passesGate(each, gate) });

    return {
      doc: doc.toJSON(),
      blocks: Array.flatMap(blockRegions(story.core), ({ node, region }) =>
        readBlocks(node, { gate: null, region, passes }),
      ),
      coreSeq: story.coreSeq,
    };
  });

  return {
    requests: Ref.get(requests),
    seed,
    core: (storyId: string) =>
      Effect.map(Ref.get(stories), (current) =>
        Option.map(HashMap.get(current, storyId), ({ core }) => core),
      ),
    layer: Layer.succeed(StoryCollabClient, StoryCollabClient.make({ write, read })),
  };
});

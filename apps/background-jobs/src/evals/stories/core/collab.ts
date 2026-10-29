import type { StoryGate } from "@reintersect/effect/schema";
import type {
  StoryBlockRegion,
  StoryReadBlock,
  StoryStreamState,
  StoryStreams,
  StoryWriteRequest,
} from "@reintersect/story-doc";
import type { StoryNodeJson } from "@reintersect/tiptap/isomorphic/story/attrs";
import type { Node } from "@tiptap/pm/model";
import type { BlockOrigins } from "#evals/stories/core/origins";
import type { StoryCollabReadOptions, StoryCollabWriteOptions } from "#stories/collab/types";
import { StoryGateSchema } from "@reintersect/effect/schema";
import { applyWrite, blockHash, blockRegions, passesGate, project } from "@reintersect/story-doc";
import {
  storyDoc,
  storyTestSchema,
  testProjectOptions,
  testSignature,
} from "@reintersect/story-doc/testing";
import { STORY_NODE } from "@reintersect/tiptap/isomorphic/story/attrs";
import { Transform } from "@tiptap/pm/transform";
import {
  Array,
  Clock,
  Effect,
  HashMap,
  HashSet,
  Layer,
  MutableRef,
  Option,
  Ref,
  Schema,
} from "effect";
import {
  agentOrigins,
  blockIdOf,
  NO_BLOCK_ORIGINS,
  personOrigins,
} from "#evals/stories/core/origins";
import { StoryCollabClient } from "#stories/collab/client";
import { StoryCollabNotFoundError } from "#stories/collab/errors";

export interface EvalStoryCore {
  readonly core: Node;
  readonly streams: StoryStreams;
  readonly coreSeq: number;
  readonly origins: BlockOrigins;
}

export interface EvalStoryCollabOptions {
  readonly coveredBy: (passGate: StoryGate) => ReadonlyArray<StoryGate>;
}

export interface SeedEvalStoryOptions {
  readonly storyId: string;
  readonly emoji: string | null;
  readonly title: string;
  readonly now?: ReadonlyArray<StoryNodeJson>;
}

export interface PersonEditResult {
  readonly doc: Node;
  readonly edited: ReadonlyArray<string>;
}

export interface EditAsPersonOptions {
  readonly storyId: string;
  readonly at: number;
  readonly edit: (core: Node) => Option.Option<PersonEditResult>;
}

interface BlockScope {
  readonly gate: StoryGate | null;
  readonly region: StoryBlockRegion;
  readonly passes: (gate: unknown) => boolean;
  readonly origins: BlockOrigins;
}

const sectionGateOf = (node: Node) =>
  node.type.name === STORY_NODE.privateSection
    ? Schema.decodeUnknownOption(StoryGateSchema)(node.attrs.gate)
    : Option.none<StoryGate>();

const readBlocks = (node: Node, scope: BlockScope): ReadonlyArray<StoryReadBlock> => {
  if (node.type.name === STORY_NODE.privateSection && !scope.passes(node.attrs.gate)) return [];

  const gate = Option.getOrElse(sectionGateOf(node), () => scope.gate);
  const own = Option.map(blockIdOf(node), (blockId) => ({
    blockId,
    hash: blockHash(node),
    gate,
    origin: Option.getOrNull(HashMap.get(scope.origins, blockId)),
    region: scope.region,
  }));

  return [
    ...Option.toArray(own),
    ...Array.flatMap(node.children, (child) => readBlocks(child, { ...scope, gate })),
  ];
};

interface ApplyEvalWriteOptions {
  readonly story: EvalStoryCore;
  readonly request: StoryWriteRequest;
  readonly now: number;
  readonly newBlockId: () => string;
  readonly coveredBy: EvalStoryCollabOptions["coveredBy"];
}

const applyEvalWrite = ({ story, request, now, newBlockId, coveredBy }: ApplyEvalWriteOptions) => {
  const { passGate } = request.origin;
  const covered = HashSet.fromIterable(passGate === null ? [] : coveredBy(passGate));
  const tr = new Transform(story.core);
  const { results, streams } = applyWrite(tr, request, {
    schema: storyTestSchema(),
    isProtected: (blockId) =>
      Option.exists(HashMap.get(story.origins, blockId), ({ humanAuthored }) => humanAuthored),
    passGateCovers: (gate) =>
      passGate === null || (gate !== null && (gate === passGate || HashSet.has(covered, gate))),
    newBlockId,
    now,
    streams: story.streams,
    absorbSource: () => Option.none(),
  });
  const coreSeq = tr.docChanged ? story.coreSeq + 1 : story.coreSeq;
  const origins = agentOrigins({
    origins: story.origins,
    before: story.core,
    after: tr.doc,
    results,
    writeId: request.origin.writeId,
    requestedByMemberId: request.origin.requestedByMemberId,
    at: now,
  });

  return { story: { core: tr.doc, streams, coreSeq, origins }, result: { coreSeq, results } };
};

export const makeEvalStoryCollab = ({ coveredBy }: EvalStoryCollabOptions) =>
  Effect.gen(function* () {
    const stories = yield* Ref.make(HashMap.empty<string, EvalStoryCore>());

    const blockIds = MutableRef.make(0);
    const newBlockId = () => `eval${MutableRef.incrementAndGet(blockIds)}`;
    const notFound = (storyId: string) => Effect.fail(new StoryCollabNotFoundError({ storyId }));
    const storyOf = (storyId: string) =>
      Effect.map(Ref.get(stories), (current) => HashMap.get(current, storyId));

    const write = Effect.fn("evals.stories.core.write")(function* ({
      storyId,
      request,
    }: StoryCollabWriteOptions) {
      const now = yield* Clock.currentTimeMillis;

      const result = yield* Ref.modify(stories, (current) =>
        Option.match(HashMap.get(current, storyId), {
          onNone: () => [Option.none(), current] as const,
          onSome: (story) => {
            const applied = applyEvalWrite({ story, request, now, newBlockId, coveredBy });

            return [
              Option.some(applied.result),
              HashMap.set(current, storyId, applied.story),
            ] as const;
          },
        }),
      );

      return yield* Option.match(result, {
        onNone: () => notFound(storyId),
        onSome: Effect.succeed,
      });
    });

    const read = Effect.fn("evals.stories.core.read")(function* ({
      storyId,
      request,
    }: StoryCollabReadOptions) {
      const story = yield* Effect.flatMap(storyOf(storyId), (found) =>
        Option.match(found, { onNone: () => notFound(storyId), onSome: Effect.succeed }),
      );
      const signature = Option.map(Option.fromNullable(request.gates), (gates) =>
        testSignature(...gates),
      );
      const doc = yield* Option.match(signature, {
        onNone: () => Effect.succeed(story.core),
        onSome: (each) =>
          Effect.map(
            Effect.orDie(project(story.core, testProjectOptions(each))),
            ({ doc: view }) => view,
          ),
      });
      const passes = (gate: unknown) =>
        Option.match(signature, { onNone: () => true, onSome: (each) => passesGate(each, gate) });

      return {
        doc: doc.toJSON(),
        blocks: Array.flatMap(blockRegions(story.core), ({ node, region }) =>
          readBlocks(node, { gate: null, region, passes, origins: story.origins }),
        ),
        coreSeq: story.coreSeq,
      };
    });

    const seed = Effect.fn("evals.stories.core.seed")(function* ({
      storyId,
      emoji,
      title,
      now = [],
    }: SeedEvalStoryOptions) {
      yield* Ref.update(stories, (current) =>
        HashMap.set(current, storyId, {
          core: storyDoc(""),
          streams: new Map<string, StoryStreamState>(),
          coreSeq: 0,
          origins: NO_BLOCK_ORIGINS,
        }),
      );

      return yield* write({
        storyId,
        request: {
          origin: {
            kind: "agent",
            writeId: `init:${storyId}`,
            passGate: null,
            revisionId: null,
            steerId: null,
            requestedByMemberId: null,
          },
          ops: [{ _tag: "initStory", emoji, title, regions: { now, history: [] } }],
          durability: "applied",
        },
      });
    });

    const editAsPerson = ({ storyId, at, edit }: EditAsPersonOptions) =>
      Ref.modify(stories, (current) =>
        Option.match(
          Option.flatMap(HashMap.get(current, storyId), (story) =>
            Option.map(edit(story.core), (changed) => ({ story, changed })),
          ),
          {
            onNone: () => [false, current] as const,
            onSome: ({ story, changed }) =>
              [
                true,
                HashMap.set(current, storyId, {
                  ...story,
                  core: changed.doc,
                  coreSeq: story.coreSeq + 1,
                  origins: personOrigins({
                    origins: story.origins,
                    before: story.core,
                    after: changed.doc,
                    edited: changed.edited,
                    at,
                  }),
                }),
              ] as const,
          },
        ),
      );

    return {
      seed,
      story: storyOf,
      editAsPerson,
      layer: Layer.succeed(StoryCollabClient, StoryCollabClient.make({ write, read })),
    };
  });

export type EvalStoryCollab = Effect.Effect.Success<ReturnType<typeof makeEvalStoryCollab>>;

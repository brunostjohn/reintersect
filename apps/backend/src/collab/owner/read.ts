import type {
  StoryBlockOriginSummary,
  StoryBlockRegion,
  StoryReadBlock,
  StoryReadRequest,
} from "@reintersect/story-doc";
import type { Node } from "@tiptap/pm/model";
import type { OwnerStory } from "#collab/owner/state";
import { type StoryGate, StoryGateSchema } from "@reintersect/effect/schema";
import { blockHash, blockRegions, passesGate, StoryBlockIdSchema } from "@reintersect/story-doc";
import { STORY_BLOCK_ID_ATTR, STORY_NODE } from "@reintersect/tiptap/isomorphic/story/attrs";
import { Array, Either, HashMap, Option, Schema } from "effect";
import { projectView } from "#collab/owner/state";
import { signatureHash } from "#collab/room";
import { StoryLeakRefusedError } from "#collab/types";

interface BlockScope {
  readonly gate: StoryGate | null;
  readonly region: StoryBlockRegion;
  readonly passes: (gate: unknown) => boolean;
  readonly origins: HashMap.HashMap<string, StoryBlockOriginSummary>;
}

interface ReadStoryOptions {
  readonly story: OwnerStory;
  readonly request: StoryReadRequest;
  readonly origins: HashMap.HashMap<string, StoryBlockOriginSummary>;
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
      origin: Option.getOrNull(HashMap.get(scope.origins, blockId)),
      region: scope.region,
    }),
  );

  return [
    ...Option.toArray(own),
    ...Array.flatMap(node.children, (child) => readBlocks(child, { ...scope, gate })),
  ];
};

const signatureOf = (story: OwnerStory, gates: ReadonlyArray<StoryGate>) => ({
  gates: new Set(gates),
  sigHash: signatureHash({ salt: story.salt, gates }),
});

export const readStory = ({ story, request, origins }: ReadStoryOptions) => {
  const signature = Option.map(Option.fromNullable(request.gates), (gates) =>
    signatureOf(story, gates),
  );
  const doc = Option.match(signature, {
    onNone: () => Either.right(story.core),
    onSome: (each) =>
      Either.match(projectView({ story, core: story.core, signature: each }), {
        onLeft: () =>
          Either.left(new StoryLeakRefusedError({ storyId: story.storyId, sigHash: each.sigHash })),
        onRight: ({ doc: projected }) => Either.right(projected),
      }),
  });
  const passes = (gate: unknown) =>
    Option.match(signature, { onNone: () => true, onSome: (each) => passesGate(each, gate) });

  return Either.map(doc, (visible) => ({
    doc: visible.toJSON(),
    blocks: Array.flatMap(blockRegions(story.core), ({ node, region }) =>
      readBlocks(node, { gate: null, region, passes, origins }),
    ),
    coreSeq: story.coreSeq,
  }));
};

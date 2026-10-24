import type { JSONContent } from "@tiptap/core";
import type { BlockDraft, PendingAgentBlock, PlaceAgentBlocksOptions } from "./types.ts";
import { createId } from "@paralleldrive/cuid2";
import {
  IntegrationBlockAssetStore,
  IntegrationBlockUi,
  insertAgentBlock,
  systemAppIdOf,
} from "@reintersect/effect/services";
import {
  decodeIntegrationBlockAttrs,
  getIntegrationBlocks,
  INTEGRATION_BLOCK,
  IntegrationBlockAttrsSchema,
  makeIntegrationBlockNode,
} from "@reintersect/tiptap/isomorphic";
import { validateBlockUiDocument } from "@reintersect/tiptap/isomorphic/blockUi";
import { Array, Effect, Either, HashMap, HashSet, Option, pipe, Schema } from "effect";

export interface PendingBlockOptions {
  readonly draft: BlockDraft;
  readonly organizationId: string;
}

export const pendingBlockOf = Effect.fn("circleAgent.visualReply.pendingBlock")(function* ({
  draft,
  organizationId,
}: PendingBlockOptions) {
  const validated = yield* Effect.option(validateBlockUiDocument(draft.tree));
  const blockId = yield* Effect.sync(createId);

  return Option.flatMap(
    Option.all({ tree: validated, summary: draft.summary }),
    ({ tree, summary }) =>
      Option.map(
        Schema.decodeUnknownOption(IntegrationBlockAttrsSchema)({
          blockId,
          appId: systemAppIdOf(organizationId),
          blockType: draft.blockType,
          title: draft.title,
          summary,
        }),
        (attrs) => ({
          node: makeIntegrationBlockNode(attrs),
          pending: {
            blockId,
            blockType: attrs.blockType,
            title: attrs.title,
            summary: attrs.summary,
            tree,
            fallback: draft.fallback,
          } satisfies PendingAgentBlock,
        }),
      ),
  );
});

const withFallbacks = (
  node: JSONContent,
  fallbacks: HashMap.HashMap<string, ReadonlyArray<JSONContent>>,
): JSONContent =>
  node.content === undefined
    ? node
    : {
        ...node,
        content: Array.flatMap(node.content, (child) =>
          child.type === INTEGRATION_BLOCK
            ? pipe(
                Either.getRight(decodeIntegrationBlockAttrs(child.attrs)),
                Option.flatMap(({ blockId }) => HashMap.get(fallbacks, blockId)),
                Option.getOrElse(() => [child]),
              )
            : [withFallbacks(child, fallbacks)],
        ),
      };

export const placeAgentBlocks = Effect.fn("circleAgent.visualReply.placeAgentBlocks")(function* ({
  content,
  pendingBlocks,
  organizationId,
  circleId,
  creatorMemberId,
}: PlaceAgentBlocksOptions) {
  const ui = yield* Effect.serviceOption(IntegrationBlockUi);
  const assets = yield* Effect.serviceOption(IntegrationBlockAssetStore);

  const present = HashSet.fromIterable(
    Array.map(getIntegrationBlocks(content), ({ blockId }) => blockId),
  );
  const placed = Array.filter(pendingBlocks, ({ blockId }) => HashSet.has(present, blockId));

  if (!Array.isNonEmptyReadonlyArray(placed)) return content;

  const insertOne = (block: PendingAgentBlock) =>
    insertAgentBlock({
      organizationId,
      blockId: block.blockId,
      blockType: block.blockType,
      tree: block.tree,
      summary: block.summary,
      title: block.title,
      host: { kind: "reply", circleId },
      creatorMemberId,
    }).pipe(
      Effect.as(true),
      Effect.catchAll((error) =>
        Effect.logWarning("Could not insert an agent block, so it posts as text", {
          blockId: block.blockId,
          reason: error._tag,
        }).pipe(Effect.as(false)),
      ),
    );

  const inserted = yield* Option.match(Option.all({ ui, assets }), {
    onNone: () => Effect.succeed(Array.map(placed, () => false)),
    onSome: (services) =>
      Effect.forEach(placed, insertOne).pipe(
        Effect.provideService(IntegrationBlockUi, services.ui),
        Effect.provideService(IntegrationBlockAssetStore, services.assets),
      ),
  });
  const fallbacks = HashMap.fromIterable(
    Array.filterMap(Array.zip(placed, inserted), ([block, ok]) =>
      ok ? Option.none() : Option.some([block.blockId, block.fallback] as const),
    ),
  );

  yield* Effect.annotateCurrentSpan({
    "circle_agent.agent_blocks": placed.length,
    "circle_agent.agent_blocks_as_text": HashMap.size(fallbacks),
  });

  return withFallbacks(content, fallbacks);
});

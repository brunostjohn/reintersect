import type {
  IntegrationReferenceBlocksService,
  ProjectedReferenceBlock,
  ReferenceKindScope,
  RenderedReferenceBlock,
  StaticReferenceBlock,
} from "./types";
import { Array, Context, Effect, Option, pipe, Schema } from "effect";
import { IntegrationReferenceBlock } from "#schema/externalReferences/integration";

export const INTEGRATION_REFERENCE_BLOCK_TEXT_MAX_LENGTH = 20_000;

export class IntegrationReferenceBlocks extends Context.Tag(
  "@reintersect/effect/IntegrationReferenceBlocks",
)<IntegrationReferenceBlocks, IntegrationReferenceBlocksService>() {}

interface AudienceNode {
  readonly attrs?: { readonly audience?: unknown };
  readonly content?: ReadonlyArray<AudienceNode>;
}

const AudienceNodeSchema: Schema.Schema<AudienceNode> = Schema.Struct({
  attrs: Schema.optional(Schema.Struct({ audience: Schema.optional(Schema.Unknown) })),
  content: Schema.optional(Schema.Array(Schema.suspend(() => AudienceNodeSchema))),
});

const carriesAudience = (node: AudienceNode): boolean =>
  node.attrs?.audience !== undefined || Array.some(node.content ?? [], carriesAudience);

const unrestricted = (block: unknown) =>
  Option.exists(
    Schema.decodeUnknownOption(AudienceNodeSchema)(block),
    (root) => !carriesAudience(root),
  );

export const staticReferenceBlock = ({ actionRefs, block, text }: ProjectedReferenceBlock) =>
  pipe(
    Schema.decodeUnknownOption(IntegrationReferenceBlock)(block),
    Option.filter(() => Array.isEmptyReadonlyArray(actionRefs) && unrestricted(block)),
    Option.map(
      (tree): StaticReferenceBlock => ({
        block: tree,
        blockText: text.slice(0, INTEGRATION_REFERENCE_BLOCK_TEXT_MAX_LENGTH),
      }),
    ),
  );

export const projectReferenceBlock = Effect.fn("appReferences.projectBlock")(function* (
  rendered: RenderedReferenceBlock,
  { appId, kind }: ReferenceKindScope,
) {
  const blocks = yield* IntegrationReferenceBlocks;

  return yield* blocks.project(rendered.tree).pipe(
    Effect.map(staticReferenceBlock),
    Effect.tap((block) =>
      Effect.logInfo("Left out an interactive app reference block", { appId, kind }).pipe(
        Effect.when(() => Option.isNone(block)),
      ),
    ),
    Effect.catchTag("IntegrationReferenceBlockInvalidError", ({ reasons }) =>
      Effect.logWarning("An app returned a reference block that failed validation", {
        appId,
        kind,
        reasons,
      }).pipe(Effect.as(Option.none<StaticReferenceBlock>())),
    ),
  );
});

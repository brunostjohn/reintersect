import type { LoadedIntegrationBlock } from "@reintersect/effect/services";
import { IntegrationBlockAttrsSchema } from "@reintersect/tiptap/isomorphic";
import { BlockUiEnvelopeSchema } from "@reintersect/tiptap/isomorphic/blockUi";
import { Option, pipe, Schema } from "effect";

type PreviewedBlock = Pick<
  LoadedIntegrationBlock,
  "id" | "appId" | "blockType" | "summary" | "tree" | "postId" | "messageId"
>;

const placedBlockAttrs = (block: PreviewedBlock, title: string) =>
  pipe(
    Option.liftPredicate(block, ({ postId, messageId }) => postId !== null || messageId !== null),
    Option.flatMap(({ id, appId, blockType, summary }) =>
      Schema.decodeUnknownOption(IntegrationBlockAttrsSchema)({
        blockId: id,
        appId,
        blockType,
        title,
        summary,
      }),
    ),
  );

export const approvalPreviewOf = (block: PreviewedBlock, title: string) => ({
  ...Option.match(Schema.decodeUnknownOption(BlockUiEnvelopeSchema)(block.tree), {
    onNone: () => ({}),
    onSome: (preview) => ({ preview }),
  }),
  ...Option.match(placedBlockAttrs(block, title), {
    onNone: () => ({}),
    onSome: (previewBlock) => ({ previewBlock }),
  }),
});

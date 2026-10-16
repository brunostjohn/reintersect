import { decodeIntegrationBlockAttrs, INTEGRATION_BLOCK } from "@reintersect/tiptap/isomorphic";
import { Array, Either, Option, pipe, Schema } from "effect";
import { collectDocumentNodes } from "#public/documentTraversal";

const CHOICE_GROUP = "uiChoiceGroup";

const decodeHostResults = Schema.decodeUnknownOption(
  Schema.Struct({
    input: Schema.String,
    results: Schema.Literal("host"),
    anonymous: Schema.optional(Schema.Literal(false)),
  }),
);

export const hostTallyInputs = (tree: unknown) =>
  Array.dedupe(
    Array.filterMap(collectDocumentNodes(tree), ({ node }) =>
      pipe(
        Option.liftPredicate(node, ({ type }) => type === CHOICE_GROUP),
        Option.flatMap(({ attrs }) => decodeHostResults(attrs)),
        Option.map(({ input }) => input),
      ),
    ),
  );

export const integrationBlockIdsOf = (content: unknown) =>
  Array.dedupe(
    Array.filterMap(collectDocumentNodes(content), ({ node }) =>
      pipe(
        Option.liftPredicate(node, ({ type }) => type === INTEGRATION_BLOCK),
        Option.flatMap(({ attrs }) => Either.getRight(decodeIntegrationBlockAttrs(attrs))),
        Option.map(({ blockId }) => blockId),
      ),
    ),
  );

export interface BlockPlacement {
  readonly postId: string | null;
  readonly commentId: string | null;
}

export const isHostedBy = (block: BlockPlacement, itemId: string) =>
  block.commentId === itemId || (block.commentId === null && block.postId === itemId);

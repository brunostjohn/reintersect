import type { JSONContent } from "@tiptap/core";
import { PrismaService } from "@reintersect/database";
import {
  decodeIntegrationBlockAttrs,
  INTEGRATION_BLOCK,
  IntegrationBlockAttrsSchema,
} from "@reintersect/tiptap/isomorphic";
import { Array, Effect, Either, HashMap, Option, pipe, Schema } from "effect";

const decodeAttrs = Schema.decodeUnknownOption(IntegrationBlockAttrsSchema);

const documentNodes = (node: JSONContent): ReadonlyArray<JSONContent> => [
  node,
  ...Array.flatMap(node.content ?? [], documentNodes),
];

const blockAttrsOf = (node: JSONContent) =>
  pipe(
    Option.liftPredicate(node, ({ type }) => type === INTEGRATION_BLOCK),
    Option.flatMap(({ attrs }) => Either.getRight(decodeIntegrationBlockAttrs(attrs))),
  );

export const blockAtomsOf = (content: JSONContent) =>
  pipe(
    Array.filterMap(documentNodes(content), blockAttrsOf),
    Array.dedupeWith((a, b) => a.blockId === b.blockId),
  );

const liveNode =
  (summaries: HashMap.HashMap<string, string>) =>
  (node: JSONContent): JSONContent =>
    pipe(
      blockAttrsOf(node),
      Option.flatMap((attrs) =>
        Option.flatMap(HashMap.get(summaries, attrs.blockId), (summary) =>
          decodeAttrs({ ...attrs, summary }),
        ),
      ),
      Option.match({
        onSome: (attrs) => ({ ...node, attrs }),
        onNone: () =>
          Option.match(Option.fromNullable(node.content), {
            onNone: () => node,
            onSome: (content) => ({ ...node, content: Array.map(content, liveNode(summaries)) }),
          }),
      }),
    );

export interface BlockLocation {
  readonly postId: string | null;
  readonly commentId: string | null;
}

export const blockHostWhere = ({ postId, commentId }: BlockLocation) =>
  commentId === null ? { postId, commentId } : { commentId };

export interface WithLiveBlockSummariesOptions extends BlockLocation {
  readonly content: JSONContent;
}

export const withLiveBlockSummaries = Effect.fn("connect.withLiveBlockSummaries")(function* ({
  postId,
  commentId,
  content,
}: WithLiveBlockSummariesOptions) {
  const db = yield* PrismaService;

  const blockIds = Array.map(blockAtomsOf(content), ({ blockId }) => blockId);

  if (!Array.isNonEmptyReadonlyArray(blockIds)) return content;

  const rows = yield* db.integrationBlock.findMany({
    where: { id: { in: blockIds }, ...blockHostWhere({ postId, commentId }), removedAt: null },
    select: { id: true, summary: true },
  });

  return liveNode(
    HashMap.fromIterable(Array.map(rows, ({ id, summary }) => [id, summary] as const)),
  )(content);
});

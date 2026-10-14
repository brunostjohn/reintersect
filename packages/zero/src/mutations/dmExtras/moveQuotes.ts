import type { ReadonlyJSONValue } from "@reintersect/database/zero";
import type { JSONContent } from "@tiptap/core";
import { TransactionService } from "@reintersect/effect/clientServices";
import {
  decodeQuoteAttrs,
  getQuoteNodes,
  mapQuoteNodes,
  type QuoteSource,
  quoteContentBlocks,
} from "@reintersect/tiptap/isomorphic";
import { Array, Effect, Either, Match, Option } from "effect";
import { builder } from "#builder";

interface QuoteSourceInCircleOptions {
  readonly source: QuoteSource;
  readonly teamId: string;
}

const isFound = (row: unknown) => row !== undefined;

const quoteSourceInCircle = Effect.fn("dmExtras.quoteSourceInCircle")(function* ({
  source,
  teamId,
}: QuoteSourceInCircleOptions) {
  const tx = yield* TransactionService;

  const postInCircle = (id: string) =>
    tx
      .run(builder.teamMessageBoardPost.where("id", "=", id).where("teamId", "=", teamId).one())
      .pipe(Effect.map(isFound));
  const replyInCircle = (id: string) =>
    tx
      .run(
        builder.teamMessageBoardPostComment
          .where("id", "=", id)
          .where(({ or, cmp, exists }) =>
            or(
              cmp("teamId", "=", teamId),
              exists("post", (post) => post.where("teamId", "=", teamId)),
            ),
          )
          .one(),
      )
      .pipe(Effect.map(isFound));
  const callInCircle = (id: string) =>
    tx
      .run(builder.call.where("id", "=", id).where("teamId", "=", teamId).one())
      .pipe(Effect.map(isFound));
  const uploadInCircle = (id: string) =>
    tx.run(builder.fileUpload.where("id", "=", id).one()).pipe(
      Effect.flatMap((upload) =>
        Option.match(Option.fromNullable(upload?.locationId), {
          onNone: () => Effect.succeed(false),
          onSome: (locationId) =>
            Match.value(upload?.uploadLocation).pipe(
              Match.when("Post", () => postInCircle(locationId)),
              Match.when("Comment", () => replyInCircle(locationId)),
              Match.orElse(() => Effect.succeed(false)),
            ),
        }),
      ),
    );

  return yield* Match.value(source).pipe(
    Match.when({ kind: "post" }, ({ id }) => postInCircle(id)),
    Match.when({ kind: "reply" }, ({ id }) => replyInCircle(id)),
    Match.when({ kind: "video" }, ({ id }) => uploadInCircle(id)),
    Match.when({ kind: "call" }, ({ id }) => callInCircle(id)),
    Match.when({ kind: "callMessage" }, ({ callId }) => callInCircle(callId)),
    Match.when({ kind: "callSummary" }, ({ id }) => callInCircle(id)),
    Match.exhaustive,
  );
});

interface MovedContentOptions {
  readonly content: ReadonlyJSONValue;
  readonly teamId: string;
}

export const movedContentForCircle = Effect.fn("dmExtras.movedContentForCircle")(function* ({
  content,
  teamId,
}: MovedContentOptions) {
  const document = content as JSONContent;
  const sourced = Array.filterMap(getQuoteNodes(document), (quote) =>
    Option.map(Either.getRight(decodeQuoteAttrs(quote.attrs)), ({ source }) => ({ quote, source })),
  );

  const readable = yield* Effect.filter(sourced, ({ source }) =>
    quoteSourceInCircle({ source, teamId }),
  );
  const kept = new Set(Array.map(readable, ({ quote }) => quote));

  return mapQuoteNodes(document, (quote) =>
    kept.has(quote)
      ? quote
      : { type: "blockquote", content: quoteContentBlocks(quote.content ?? []) },
  );
});

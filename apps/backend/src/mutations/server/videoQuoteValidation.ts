import type { QuoteVideoSource } from "@reintersect/tiptap/isomorphic";
import type { SessionCtx } from "@reintersect/zero/helpers";
import type { JSONContent } from "@tiptap/core";
import { TransactionService } from "@reintersect/effect/clientServices";
import { projectAnchorText } from "@reintersect/tiptap/isomorphic";
import { builder } from "@reintersect/zero";
import { InvalidArgumentException } from "@reintersect/zero/effect/errors";
import { hasActiveTeamMemberBySession, inAccessibleTeamBySession } from "@reintersect/zero/helpers";
import { ServerDbTransaction } from "@reintersect/zero/server";
import { Array, Effect, Match, Option, Schema } from "effect";
import { normalizeQuotedText } from "#mutations/server/callQuoteValidation";
import { embedsOnlySourceNodes } from "#mutations/server/quoteEmbeds";

interface VideoQuoteOptions {
  readonly quote: JSONContent;
  readonly source: QuoteVideoSource;
  readonly ctx: SessionCtx;
}

const TRANSCRIPT_CUE_TOLERANCE_MS = 1000;

const TRANSCRIPT_EMBEDS: JSONContent = { type: "doc" };

const unreadableVideoQuote = () =>
  new InvalidArgumentException({
    argumentName: "content",
    message: "Quotes must reference a moment in a video you can read",
  });

const unmatchedTranscript = () =>
  new InvalidArgumentException({
    argumentName: "content",
    message: "Quoted text must match the transcript at that moment",
  });

const CUES_AT_MOMENT_SQL = `
  SELECT "text"
  FROM "VideoAssetTranscriptCue"
  WHERE "fileUploadId" = $1
    AND "startMs" <= $2
    AND "endMs" >= $3
`;

const decodeTranscriptCue = Schema.decodeUnknownOption(Schema.Struct({ text: Schema.String }));

const isFound = (row: unknown) => row !== undefined;

type ReadableVideoOptions = Pick<VideoQuoteOptions, "source" | "ctx">;

const isReadableVideo = Effect.fn("quoteValidation.isReadableVideo")(function* ({
  source,
  ctx,
}: ReadableVideoOptions) {
  const tx = yield* TransactionService;

  const upload = yield* tx.run(
    builder.fileUpload.where("id", "=", source.id).where("status", "=", "Uploaded").one(),
  );
  const asset = yield* tx.run(builder.videoAsset.where("fileUploadId", "=", source.id).one());
  const located = Option.all({
    location: Option.fromNullable(upload?.uploadLocation),
    id: Option.fromNullable(upload?.locationId),
  });

  if (asset === undefined) return false;

  return yield* Option.match(located, {
    onNone: () => Effect.succeed(false),
    onSome: ({ location, id }) =>
      Match.value(location).pipe(
        Match.when("Post", () =>
          tx
            .run(
              inAccessibleTeamBySession(ctx)(builder.teamMessageBoardPost)
                .where("id", "=", id)
                .one(),
            )
            .pipe(Effect.map(isFound)),
        ),
        Match.when("Comment", () =>
          tx
            .run(
              builder.teamMessageBoardPostComment
                .where("id", "=", id)
                .where(({ or, exists }) =>
                  or(
                    exists("post", inAccessibleTeamBySession(ctx)),
                    exists("team", hasActiveTeamMemberBySession(ctx)),
                  ),
                )
                .one(),
            )
            .pipe(Effect.map(isFound)),
        ),
        Match.when("Message", () =>
          tx
            .run(
              builder.memberChatMessage
                .where("id", "=", id)
                .where(({ or, cmp }) =>
                  or(cmp("fromMemberId", "=", ctx.memberId), cmp("toMemberId", "=", ctx.memberId)),
                )
                .one(),
            )
            .pipe(Effect.map(isFound)),
        ),
        Match.when("PostDraft", () =>
          tx
            .run(builder.postDraft.where("id", "=", id).where("memberId", "=", ctx.memberId).one())
            .pipe(Effect.map(isFound)),
        ),
        Match.whenOr("ChatArchive", "IntegrationBlock", "IntegrationBlockMirror", () =>
          Effect.succeed(false),
        ),
        Match.exhaustive,
      ),
  });
});

export const validateVideoQuote = Effect.fn("quoteValidation.validateVideoQuote")(function* ({
  quote,
  source,
  ctx,
}: VideoQuoteOptions) {
  const db = yield* ServerDbTransaction;

  if (!(yield* isReadableVideo({ source, ctx }))) return yield* unreadableVideoQuote();

  const rows = yield* db.query(CUES_AT_MOMENT_SQL, [
    source.id,
    source.timeMs + TRANSCRIPT_CUE_TOLERANCE_MS,
    source.timeMs - TRANSCRIPT_CUE_TOLERANCE_MS,
  ]);
  const cues = Array.filterMap(rows, (row) => decodeTranscriptCue(row));
  const quotedText = normalizeQuotedText(
    projectAnchorText({ type: "doc", content: quote.content ?? [] }),
  );

  const matchesTranscript =
    Array.some(cues, ({ text }) => normalizeQuotedText(text) === quotedText) &&
    embedsOnlySourceNodes(quote, TRANSCRIPT_EMBEDS);

  if (!matchesTranscript) return yield* unmatchedTranscript();
});

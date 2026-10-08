import type { QuoteVideoSource } from "@reintersect/tiptap/isomorphic";
import type { SessionCtx } from "@reintersect/zero/helpers";
import type { JSONContent } from "@tiptap/core";
import { PrismaService } from "@reintersect/database";
import { hasAccessToFile } from "@reintersect/effect/services";
import { projectAnchorText } from "@reintersect/tiptap/isomorphic";
import { InvalidArgumentException } from "@reintersect/zero/effect/errors";
import { Array, Effect, Option } from "effect";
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

export const validateVideoQuote = Effect.fn("quoteValidation.validateVideoQuote")(function* ({
  quote,
  source,
  ctx,
}: VideoQuoteOptions) {
  const db = yield* PrismaService;

  yield* hasAccessToFile({ fileId: source.id, memberId: ctx.memberId }).pipe(
    Effect.catchTags({
      NotAllowedError: () => Effect.fail(unreadableVideoQuote()),
      NotFoundError: () => Effect.fail(unreadableVideoQuote()),
    }),
  );

  const asset = yield* db.videoAsset.findUnique({
    where: { fileUploadId: source.id },
    select: {
      cues: {
        where: {
          startMs: { lte: source.timeMs + TRANSCRIPT_CUE_TOLERANCE_MS },
          endMs: { gte: source.timeMs - TRANSCRIPT_CUE_TOLERANCE_MS },
        },
        select: { text: true },
      },
    },
  });
  const cues = yield* Option.fromNullable(asset).pipe(
    Option.map((row) => row.cues),
    Effect.mapError(unreadableVideoQuote),
  );
  const quotedText = normalizeQuotedText(
    projectAnchorText({ type: "doc", content: quote.content ?? [] }),
  );

  const matchesTranscript =
    Array.some(cues, ({ text }) => normalizeQuotedText(text) === quotedText) &&
    embedsOnlySourceNodes(quote, TRANSCRIPT_EMBEDS);

  if (!matchesTranscript) return yield* unmatchedTranscript();
});

import { PrismaService } from "@reintersect/database";
import { CUSTOM_EMOJI_CAPTION_MAX_LENGTH } from "@reintersect/effect/schema";
import { Array, Clock, Effect, Option, pipe, Schema } from "effect";
import { captionEmojiImage } from "#assets/caption";
import { readEmojiModelImage } from "#emoji/emojiModelImage";
import { createJob } from "#lib/jobs/index";

const CAPTION_CUSTOM_EMOJI_CONCURRENCY = 4;

const logCaptionSkip = (customEmojiId: string, reason: string) =>
  Effect.logInfo("Skipped a custom emoji caption", { customEmojiId, reason });

const storedCaption = (caption: string) =>
  pipe(
    Array.fromIterable(caption.trim()),
    Array.take(CUSTOM_EMOJI_CAPTION_MAX_LENGTH),
    Array.join(""),
    (clamped) => clamped.trimEnd(),
    Option.liftPredicate((clamped: string) => clamped !== ""),
    Option.getOrNull,
  );

export const CaptionCustomEmoji = createJob({
  id: "caption-custom-emoji",
  concurrency: CAPTION_CUSTOM_EMOJI_CONCURRENCY,
  payload: Schema.Struct({ id: Schema.String }),
  run: Effect.fn("CaptionCustomEmojiJob.run")(function* ({ id }) {
    const db = yield* PrismaService;

    const emoji = yield* db.customEmoji
      .findUnique({
        where: { id },
        select: {
          id: true,
          organizationId: true,
          name: true,
          image: true,
          imageAnimated: true,
          imageTransformedAt: true,
          deletedAt: true,
          captionedAt: true,
        },
      })
      .pipe(Effect.map(Option.fromNullable));
    if (Option.isNone(emoji)) return yield* logCaptionSkip(id, "missing");

    const row = emoji.value;
    yield* Effect.annotateCurrentSpan({ customEmojiId: id, organizationId: row.organizationId });
    if (row.captionedAt !== null) return yield* logCaptionSkip(id, "already-captioned");
    if (row.deletedAt !== null) return yield* logCaptionSkip(id, "removed");
    if (row.imageTransformedAt === null) return yield* logCaptionSkip(id, "untransformed");

    const image = yield* readEmojiModelImage(row).pipe(
      Effect.map(Option.some),
      Effect.catchTag("EmojiImageUnavailableError", (error) =>
        logCaptionSkip(id, error.reason).pipe(Effect.as(Option.none())),
      ),
    );
    if (Option.isNone(image)) return;

    const caption = yield* captionEmojiImage({ ...image.value, name: row.name });
    if (Option.isNone(caption)) return yield* logCaptionSkip(id, "captioning-disabled");

    const captionedAt = new Date(yield* Clock.currentTimeMillis);
    const { count } = yield* db.customEmoji.updateMany({
      where: { id, image: row.image },
      data: { caption: storedCaption(caption.value), captionedAt },
    });

    yield* Effect.annotateCurrentSpan({ matched: count });
    yield* logCaptionSkip(id, "image-replaced").pipe(Effect.when(() => count === 0));
  }),
  onFinalFailure: ({ id }) =>
    Effect.logWarning("Gave up captioning a custom emoji", { customEmojiId: id }),
});

import type { ReconcileCursor } from "./types";
import { PrismaService } from "@reintersect/database";
import { Effect, Option } from "effect";
import { captioningActive } from "#assets/caption";
import { CustomEmojiCaptionScheduler } from "#services/customEmojiCaptionScheduling";

const CAPTION_BACKFILL_BATCH_SIZE = 500;
const CAPTION_SCHEDULE_CONCURRENCY = 10;

export const UNCAPTIONED_CUSTOM_EMOJI_WHERE = {
  imageTransformedAt: { not: null },
  captionedAt: null,
  deletedAt: null,
};

const captionBackfillPage = (drain: Option.Option<ReconcileCursor>) =>
  Option.match(drain, {
    onNone: () => ({ after: {}, orderBy: { createdAt: "asc" as const } }),
    onSome: ({ customEmojiCaptions }) => ({
      after: Option.match(Option.fromNullable(customEmojiCaptions), {
        onNone: () => ({}),
        onSome: (id) => ({ id: { gt: id } }),
      }),
      orderBy: { id: "asc" as const },
    }),
  });

const scheduleUncaptionedEmojis = Effect.fn("CustomEmojiCaptionBackfill.schedule")(function* (
  drain: Option.Option<ReconcileCursor>,
) {
  const db = yield* PrismaService;
  const scheduler = yield* CustomEmojiCaptionScheduler;

  const page = captionBackfillPage(drain);
  const emojis = yield* db.customEmoji.findMany({
    where: { ...UNCAPTIONED_CUSTOM_EMOJI_WHERE, ...page.after },
    orderBy: page.orderBy,
    select: { id: true, image: true },
    take: CAPTION_BACKFILL_BATCH_SIZE,
  });
  yield* Effect.forEach(emojis, scheduler.scheduleCaption, {
    concurrency: CAPTION_SCHEDULE_CONCURRENCY,
    discard: true,
  });

  return emojis;
});

export const enqueueCustomEmojiCaptionBackfill = Effect.fn("CustomEmojiCaptionBackfill.enqueue")(
  function* (drain: Option.Option<ReconcileCursor>) {
    const active = yield* captioningActive;

    yield* Effect.annotateCurrentSpan({ captioningActive: active });

    return yield* Effect.if(active, {
      onTrue: () => scheduleUncaptionedEmojis(drain),
      onFalse: () => Effect.succeed([]),
    });
  },
);

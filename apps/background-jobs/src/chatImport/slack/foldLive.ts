import type { ImportWindow } from "@reintersect/chat-import";
import type { DayFile } from "@reintersect/slack-export";
import type { ArchiveChannel } from "#chatImport/archiveWriter";
import type { ChatImportRow } from "#chatImport/types";
import { isChannelStillLive } from "@reintersect/chat-import/proposal";
import { PrismaService } from "@reintersect/database";
import { Array, Duration, Effect, Option, pipe } from "effect";
import { captureFoldEvent } from "#chatImport/fold";

const DAY_MS = Duration.toMillis(Duration.days(1));

export interface FoldLiveness {
  readonly isArchived: boolean;
  readonly newestMessageAt: Date | null;
}

const newestDayFileMs = (dayFiles: ReadonlyArray<DayFile>) =>
  Array.match(dayFiles, {
    onEmpty: () => Option.none<number>(),
    onNonEmpty: (files) =>
      Option.some(
        Math.max(...Array.map(files, ({ date }) => Date.parse(`${date}T00:00:00.000Z`))) +
          DAY_MS -
          1,
      ),
  });

interface GuardLiveFoldOptions {
  readonly chatImport: ChatImportRow;
  readonly channel: ArchiveChannel;
  readonly liveness: ReadonlyMap<string, FoldLiveness>;
  readonly dayFiles: ReadonlyArray<DayFile>;
  readonly window: ImportWindow;
}

export const guardLiveFold = Effect.fn("chatImport.guardLiveFold")(function* ({
  chatImport,
  channel,
  liveness,
  dayFiles,
  window,
}: GuardLiveFoldOptions) {
  const db = yield* PrismaService;

  const found = Option.filter(
    Option.fromNullable(liveness.get(channel.sourceChannelId)),
    () => channel.fold,
  );

  if (Option.isNone(found)) return channel;

  const newestMs = pipe(
    Option.fromNullable(found.value.newestMessageAt),
    Option.map((date) => date.getTime()),
    Option.orElse(() => newestDayFileMs(dayFiles)),
  );
  const live = isChannelStillLive({
    isArchived: found.value.isArchived,
    newestMessageAtMs: Option.getOrNull(newestMs),
    exportNewestMs: window.endMs,
  });

  yield* Effect.annotateCurrentSpan({ "slack_import.fold.still_live": live });

  if (!live) return channel;

  const claimed = yield* db.chatImportChannel.updateMany({
    where: {
      importId: chatImport.id,
      sourceChannelId: channel.sourceChannelId,
      decision: "fold",
      foldedPostId: null,
      foldSkipReason: null,
    },
    data: { foldSkipReason: "stillLive" },
  });

  yield* captureFoldEvent({
    chatImport,
    channelId: channel.sourceChannelId,
    outcome: "still_live",
    replies: 0,
    botReplies: 0,
  }).pipe(Effect.when(() => claimed.count > 0));

  return { ...channel, fold: false };
});

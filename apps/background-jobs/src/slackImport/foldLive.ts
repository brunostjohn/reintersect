import type { DayFile, ImportWindow } from "@reintersect/slack-export";
import type { ArchiveChannel } from "#slackImport/archiveWriter";
import type { SlackImportRow } from "#slackImport/types";
import { PrismaService } from "@reintersect/database";
import { isChannelStillLive } from "@reintersect/slack-export";
import { Array, Duration, Effect, Option, pipe } from "effect";
import { captureFoldEvent } from "#slackImport/fold";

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
  readonly slackImport: SlackImportRow;
  readonly channel: ArchiveChannel;
  readonly liveness: ReadonlyMap<string, FoldLiveness>;
  readonly dayFiles: ReadonlyArray<DayFile>;
  readonly window: ImportWindow;
}

export const guardLiveFold = Effect.fn("slackImport.guardLiveFold")(function* ({
  slackImport,
  channel,
  liveness,
  dayFiles,
  window,
}: GuardLiveFoldOptions) {
  const db = yield* PrismaService;

  const found = Option.filter(
    Option.fromNullable(liveness.get(channel.slackChannelId)),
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

  const claimed = yield* db.slackImportChannel.updateMany({
    where: {
      importId: slackImport.id,
      slackChannelId: channel.slackChannelId,
      decision: "fold",
      foldedPostId: null,
      foldSkipReason: null,
    },
    data: { foldSkipReason: "stillLive" },
  });

  yield* captureFoldEvent({
    slackImport,
    channelId: channel.slackChannelId,
    outcome: "still_live",
    replies: 0,
    botReplies: 0,
  }).pipe(Effect.when(() => claimed.count > 0));

  return { ...channel, fold: false };
});

import type { SlackApiError } from "@reintersect/effect/errors";
import type { SlackBookmark, SlackToken } from "@reintersect/effect/services";
import type { ChatImportRow, ChatImportTrackStatus } from "#chatImport/types";
import { PrismaService } from "@reintersect/database";
import { TEAM_BOOKMARK_NAME_MAX_LENGTH } from "@reintersect/effect/schema";
import { Slack } from "@reintersect/effect/services";
import { shortcodeToUnicode } from "@reintersect/slack-export";
import { Array, Clock, Effect, Number, Option, pipe, Schema } from "effect";
import { generateKeyBetween } from "jittered-fractional-indexing";
import { importToken, loadActiveImport, transitionTrack } from "#chatImport/runState";
import { ChatImportScheduling } from "#chatImport/scheduling";
import { importCustomEmoji } from "#chatImport/slack/emoji";

export const EXTRAS_CHANNELS_PER_RUN = 50;

export const CIRCLES_BLOCKING_EXTRAS: ReadonlyArray<ChatImportTrackStatus> = [
  "queued",
  "running",
  "failed",
];

class SlackBookmarkAlreadyLinked extends Schema.TaggedError<SlackBookmarkAlreadyLinked>()(
  "SlackBookmarkAlreadyLinked",
  { importId: Schema.String },
) {}

interface ExtrasChannel {
  readonly sourceChannelId: string;
  readonly teamId: string;
}

const bookmarkName = (bookmark: SlackBookmark, href: string) =>
  (bookmark.title.trim() || href).slice(0, TEAM_BOOKMARK_NAME_MAX_LENGTH);

const isWebLink = (href: string) => /^https?:\/\//i.test(href);

const awaitsCircles = ({ circlesConfirmedAt, circlesStatus }: ChatImportRow) =>
  circlesConfirmedAt !== null && Array.contains(CIRCLES_BLOCKING_EXTRAS, circlesStatus);

const bookmarkEmoji = (bookmark: SlackBookmark) =>
  pipe(
    bookmark.emoji,
    Option.map((emoji) => emoji.replace(/^:+|:+$/g, "")),
    Option.flatMap((shortcode) => shortcodeToUnicode(shortcode)),
    Option.getOrNull,
  );

interface ImportBookmarksOptions {
  readonly importId: string;
  readonly token: SlackToken;
  readonly channel: ExtrasChannel;
  readonly addedByMemberId: string | null;
}

const importChannelBookmarks = Effect.fn("chatImport.importChannelBookmarks")(function* ({
  importId,
  token,
  channel,
  addedByMemberId,
}: ImportBookmarksOptions) {
  const db = yield* PrismaService;
  const slack = yield* Slack;

  const bookmarks = yield* slack.listBookmarks({ token, channelId: channel.sourceChannelId });
  const linked = Array.filterMap(bookmarks, (bookmark) =>
    Option.map(Option.filter(bookmark.link, isWebLink), (href) => ({ bookmark, href })),
  );

  if (!Array.isNonEmptyReadonlyArray(linked)) return 0;

  yield* db.chatImportBookmark.createMany({
    data: Array.map(linked, ({ bookmark }) => ({
      importId,
      sourceChannelId: channel.sourceChannelId,
      sourceBookmarkId: bookmark.id,
    })),
    skipDuplicates: true,
  });

  const pending = yield* db.chatImportBookmark.findMany({
    where: {
      importId,
      teamBookmarkId: null,
      sourceBookmarkId: { in: Array.map(linked, ({ bookmark }) => bookmark.id) },
    },
    select: { id: true, sourceBookmarkId: true },
  });
  const pendingIds = new Map(Array.map(pending, (row) => [row.sourceBookmarkId, row.id] as const));
  const created = yield* Effect.forEach(
    Array.filterMap(linked, (entry) =>
      Option.map(Option.fromNullable(pendingIds.get(entry.bookmark.id)), (rowId) => ({
        ...entry,
        rowId,
      })),
    ),
    ({ bookmark, href, rowId }) =>
      db
        .$transaction(
          Effect.gen(function* () {
            const last = yield* db.teamBookmark.findFirst({
              where: { teamId: channel.teamId, parentId: null },
              orderBy: [{ position: "desc" }, { id: "desc" }],
              select: { position: true },
            });
            const teamBookmark = yield* db.teamBookmark.create({
              data: {
                teamId: channel.teamId,
                kind: "link",
                name: bookmarkName(bookmark, href),
                href,
                emoji: bookmarkEmoji(bookmark),
                position: generateKeyBetween(last?.position ?? null, null),
                addedByMemberId,
              },
              select: { id: true },
            });

            const claimed = yield* db.chatImportBookmark.updateMany({
              where: { id: rowId, teamBookmarkId: null },
              data: { teamBookmarkId: teamBookmark.id },
            });

            if (claimed.count === 0) return yield* new SlackBookmarkAlreadyLinked({ importId });
          }),
        )
        .pipe(
          Effect.as(1),
          Effect.catchTag("SlackBookmarkAlreadyLinked", () => Effect.succeed(0)),
        ),
  );

  return Number.sumAll(created);
});

interface ImportPinsOptions {
  readonly importId: string;
  readonly token: SlackToken;
  readonly channel: ExtrasChannel;
}

const importChannelPins = Effect.fn("chatImport.importChannelPins")(function* ({
  importId,
  token,
  channel,
}: ImportPinsOptions) {
  const db = yield* PrismaService;
  const slack = yield* Slack;

  const pinned = yield* slack.listPins({ token, channelId: channel.sourceChannelId });

  yield* db.chatImportChannel.update({
    where: {
      importId_sourceChannelId: { importId, sourceChannelId: channel.sourceChannelId },
    },
    data: { pinnedMessageIds: [...pinned] },
  });
  yield* db.chatArchiveMessage.updateMany({
    where: {
      importId,
      sourceChannelId: channel.sourceChannelId,
      sourceMessageId: { in: [...pinned] },
    },
    data: { pinned: true },
  });

  return pinned.length;
});

interface ImportChannelExtrasOptions {
  readonly imported: ChatImportRow;
  readonly token: SlackToken;
  readonly channel: ExtrasChannel;
}

const importChannelExtras = Effect.fn("chatImport.importChannelExtras")(function* ({
  imported,
  token,
  channel,
}: ImportChannelExtrasOptions) {
  const db = yield* PrismaService;

  const importId = imported.id;
  const unavailable = ({ operation, cause }: SlackApiError) =>
    Effect.logDebug("Skipped unavailable Slack channel extras", {
      importId,
      sourceChannelId: channel.sourceChannelId,
      operation,
      cause: cause._tag,
    }).pipe(Effect.as(0));
  const [bookmarksCreated] = yield* Effect.all(
    [
      Effect.if(imported.includeBookmarks, {
        onTrue: () =>
          importChannelBookmarks({
            importId,
            token,
            channel,
            addedByMemberId: imported.createdByMemberId,
          }),
        onFalse: () => Effect.succeed(0),
      }).pipe(Effect.catchTag("SlackApiError", unavailable)),
      Effect.if(imported.includePins, {
        onTrue: () => importChannelPins({ importId, token, channel }),
        onFalse: () => Effect.succeed(0),
      }).pipe(Effect.catchTag("SlackApiError", unavailable)),
    ],
    { concurrency: 2 },
  );

  yield* db.chatImport.updateMany({
    where: { id: importId },
    data: { extrasCursor: channel.sourceChannelId },
  });

  return bookmarksCreated;
});

const importExtras = Effect.fn("chatImport.importExtras")(function* (imported: ChatImportRow) {
  const db = yield* PrismaService;

  const importId = imported.id;
  const token = yield* importToken(importId);
  const rows = yield* Effect.if(imported.includeBookmarks || imported.includePins, {
    onTrue: () =>
      db.chatImportChannel.findMany({
        where: {
          importId,
          decision: { not: "skip" },
          group: { teamId: { not: null } },
          sourceChannelId: { gt: imported.extrasCursor ?? undefined },
        },
        select: { sourceChannelId: true, group: { select: { teamId: true } } },
        orderBy: { sourceChannelId: "asc" },
        take: EXTRAS_CHANNELS_PER_RUN + 1,
      }),
    onFalse: () => Effect.succeed([]),
  });
  const [batch, remaining] = Array.splitAt(
    Array.filterMap(rows, ({ sourceChannelId, group }) =>
      Option.map(Option.fromNullable(group?.teamId), (teamId) => ({ sourceChannelId, teamId })),
    ),
    EXTRAS_CHANNELS_PER_RUN,
  );
  const created = yield* Effect.forEach(batch, (channel) =>
    importChannelExtras({ imported, token, channel }),
  );

  yield* Effect.annotateCurrentSpan({
    "slack_import.extras.channels": batch.length,
    "slack_import.extras.bookmarks_created": Number.sumAll(created),
    "slack_import.extras.remaining": Array.isNonEmptyReadonlyArray(remaining),
  });

  if (Array.isNonEmptyReadonlyArray(remaining)) return false;

  const bookmarksImported = yield* db.chatImportBookmark.count({
    where: { importId, teamBookmarkId: { not: null } },
  });

  yield* db.chatImport.update({ where: { id: importId }, data: { bookmarksImported } });
  yield* importCustomEmoji({ imported, token }).pipe(Effect.when(() => imported.includeEmoji));

  return true;
});

export const runChatImportExtras = Effect.fn("chatImport.runExtras")(function* (importId: string) {
  const scheduling = yield* ChatImportScheduling;

  const active = yield* loadActiveImport(importId);
  const ready = Option.filter(active, (imported) => !awaitsCircles(imported));

  yield* Effect.annotateCurrentSpan({
    "slack_import.extras.awaiting_circles": Option.exists(active, awaitsCircles),
  });

  if (Option.isNone(ready)) return;

  const started = yield* transitionTrack({
    importId,
    track: "extras",
    from: ["idle", "queued", "running"],
    to: "running",
  });

  if (!started) return;

  const continueLater = (delayMs?: number) =>
    Clock.currentTimeMillis.pipe(
      Effect.flatMap((continuation) => scheduling.extras(importId, { delayMs, continuation })),
    );
  const revoked = transitionTrack({ importId, track: "extras", from: ["running"], to: "failed" });

  yield* importExtras(ready.value).pipe(
    Effect.flatMap((finished) =>
      Effect.if(finished, {
        onTrue: () =>
          transitionTrack({ importId, track: "extras", from: ["running"], to: "completed" }),
        onFalse: () => continueLater(),
      }),
    ),
    Effect.catchTags({
      SlackRateLimitedError: ({ retryAfterMs }) => continueLater(retryAfterMs),
      SlackTokenInvalidError: () => revoked,
      ChatImportTokenMissingError: () => revoked,
    }),
  );
});

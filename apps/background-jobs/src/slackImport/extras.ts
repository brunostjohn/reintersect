import type { SlackApiError } from "@reintersect/effect/errors";
import type { SlackBookmark, SlackToken } from "@reintersect/effect/services";
import type { SlackImportRow } from "#slackImport/types";
import { PrismaService } from "@reintersect/database";
import { TEAM_BOOKMARK_NAME_MAX_LENGTH } from "@reintersect/effect/schema";
import { Slack } from "@reintersect/effect/services";
import { shortcodeToUnicode } from "@reintersect/slack-export";
import { Array, Effect, Number, Option, pipe } from "effect";
import { generateKeyBetween } from "jittered-fractional-indexing";
import { importCustomEmoji } from "#slackImport/emoji";
import { importToken, loadActiveImport, transitionTrack } from "#slackImport/runState";

interface ExtrasChannel {
  readonly slackChannelId: string;
  readonly teamId: string;
}

const isNotInChannel = ({ cause }: SlackApiError) =>
  cause._tag === "SlackPlatformCause" && cause.code === "not_in_channel";

const emptyWhenNotInChannel = (error: SlackApiError) =>
  Effect.if(isNotInChannel(error), {
    onTrue: () => Effect.succeed([]),
    onFalse: () => Effect.fail(error),
  });

const bookmarkName = (bookmark: SlackBookmark, href: string) =>
  (bookmark.title.trim() || href).slice(0, TEAM_BOOKMARK_NAME_MAX_LENGTH);

const isWebLink = (href: string) => /^https?:\/\//i.test(href);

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

const importChannelBookmarks = Effect.fn("slackImport.importChannelBookmarks")(function* ({
  importId,
  token,
  channel,
  addedByMemberId,
}: ImportBookmarksOptions) {
  const db = yield* PrismaService;
  const slack = yield* Slack;

  const bookmarks = yield* slack
    .listBookmarks({ token, channelId: channel.slackChannelId })
    .pipe(Effect.catchTag("SlackApiError", emptyWhenNotInChannel));
  const linked = Array.filterMap(bookmarks, (bookmark) =>
    Option.map(Option.filter(bookmark.link, isWebLink), (href) => ({ bookmark, href })),
  );

  if (!Array.isNonEmptyReadonlyArray(linked)) return 0;

  yield* db.slackImportBookmark.createMany({
    data: Array.map(linked, ({ bookmark }) => ({
      importId,
      slackChannelId: channel.slackChannelId,
      slackBookmarkId: bookmark.id,
    })),
    skipDuplicates: true,
  });

  const pending = yield* db.slackImportBookmark.findMany({
    where: {
      importId,
      teamBookmarkId: null,
      slackBookmarkId: { in: Array.map(linked, ({ bookmark }) => bookmark.id) },
    },
    select: { id: true, slackBookmarkId: true },
  });
  const pendingIds = new Map(Array.map(pending, (row) => [row.slackBookmarkId, row.id] as const));
  const created = yield* Effect.forEach(
    Array.filterMap(linked, (entry) =>
      Option.map(Option.fromNullable(pendingIds.get(entry.bookmark.id)), (rowId) => ({
        ...entry,
        rowId,
      })),
    ),
    ({ bookmark, href, rowId }) =>
      db.$transaction(
        Effect.gen(function* () {
          const last = yield* db.teamBookmark.findFirst({
            where: { teamId: channel.teamId, parentId: null },
            orderBy: [{ position: "desc" }, { id: "desc" }],
            select: { position: true },
          });
          const created = yield* db.teamBookmark.create({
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

          yield* db.slackImportBookmark.update({
            where: { id: rowId },
            data: { teamBookmarkId: created.id },
          });
        }),
      ),
  );

  return created.length;
});

interface ImportPinsOptions {
  readonly importId: string;
  readonly token: SlackToken;
  readonly channel: ExtrasChannel;
}

const importChannelPins = Effect.fn("slackImport.importChannelPins")(function* ({
  importId,
  token,
  channel,
}: ImportPinsOptions) {
  const db = yield* PrismaService;
  const slack = yield* Slack;

  const pinned = yield* slack
    .listPins({ token, channelId: channel.slackChannelId })
    .pipe(Effect.catchTag("SlackApiError", emptyWhenNotInChannel));

  yield* db.slackImportChannel.update({
    where: {
      importId_slackChannelId: { importId, slackChannelId: channel.slackChannelId },
    },
    data: { pinnedMessageTs: [...pinned] },
  });
  yield* db.slackArchiveMessage.updateMany({
    where: { importId, slackChannelId: channel.slackChannelId, ts: { in: [...pinned] } },
    data: { pinned: true },
  });

  return pinned.length;
});

const importExtras = Effect.fn("slackImport.importExtras")(function* (imported: SlackImportRow) {
  const db = yield* PrismaService;

  const importId = imported.id;
  const token = yield* importToken(importId);
  const rows = yield* db.slackImportChannel.findMany({
    where: { importId, decision: { not: "skip" }, group: { teamId: { not: null } } },
    select: { slackChannelId: true, group: { select: { teamId: true } } },
    orderBy: { slackChannelId: "asc" },
  });
  const channels = Array.filterMap(rows, ({ slackChannelId, group }) =>
    Option.map(Option.fromNullable(group?.teamId), (teamId) => ({ slackChannelId, teamId })),
  );

  yield* Effect.annotateCurrentSpan({ "slack_import.extras.channels": channels.length });

  const created = yield* Effect.if(imported.includeBookmarks, {
    onTrue: () =>
      Effect.forEach(channels, (channel) =>
        importChannelBookmarks({
          importId,
          token,
          channel,
          addedByMemberId: imported.createdByMemberId,
        }),
      ),
    onFalse: () => Effect.succeed([]),
  });
  const bookmarksImported = yield* db.slackImportBookmark.count({
    where: { importId, teamBookmarkId: { not: null } },
  });

  yield* Effect.annotateCurrentSpan({
    "slack_import.extras.bookmarks_created": Number.sumAll(created),
  });
  yield* db.slackImport.update({ where: { id: importId }, data: { bookmarksImported } });
  yield* Effect.forEach(channels, (channel) => importChannelPins({ importId, token, channel }), {
    discard: true,
  }).pipe(Effect.when(() => imported.includePins));
  yield* importCustomEmoji({ imported, token }).pipe(Effect.when(() => imported.includeEmoji));
});

export const runSlackImportExtras = Effect.fn("slackImport.runExtras")(function* (
  importId: string,
) {
  const active = yield* loadActiveImport(importId);

  if (Option.isNone(active)) return;

  const started = yield* transitionTrack({
    importId,
    track: "extras",
    from: ["idle", "queued", "running"],
    to: "running",
  });

  if (!started) return;

  const revoked = transitionTrack({
    importId,
    track: "extras",
    from: ["running"],
    to: "failed",
  }).pipe(Effect.as(false));
  const imported = yield* importExtras(active.value).pipe(
    Effect.as(true),
    Effect.catchTags({
      SlackTokenInvalidError: () => revoked,
      SlackImportTokenMissingError: () => revoked,
    }),
  );

  yield* transitionTrack({ importId, track: "extras", from: ["running"], to: "completed" }).pipe(
    Effect.when(() => imported),
  );
});

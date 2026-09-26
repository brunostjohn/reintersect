import type { ReactionEmojiKind, TeamBookmarkKind } from "@reintersect/effect/schema";
import { TransactionService } from "@reintersect/effect/clientServices";
import { AnalyticsService } from "@reintersect/effect/services";
import { defer } from "@reintersect/effect/utils";
import { builder } from "@reintersect/zero";
import {
  AddTeamBookmarkArgsSchema,
  MoveTeamBookmarkArgsSchema,
  RemoveTeamBookmarkArgsSchema,
  teamBookmarkClientMutators,
  UpdateTeamBookmarkArgsSchema,
} from "@reintersect/zero/mutations";
import { Effect, Option } from "effect";
import { requireWorkspaceReactionKey } from "#mutations/server/reactionKey";
import {
  bindBookmarkReference,
  unbindBookmarkReferences,
} from "#mutations/server/teamBookmarkReference";
import { defineServerEffectMutator } from "#zero/effect/server";

type BookmarkEmojiKind = ReactionEmojiKind | "none";

interface BookmarkAnalyticsSource {
  readonly id: string;
  readonly teamId: string;
  readonly kind: TeamBookmarkKind;
  readonly parentId: string | null;
}

const findBookmark = Effect.fn("teamBookmark.find.server")(function* (id: string) {
  const tx = yield* TransactionService;

  return yield* tx
    .run(builder.teamBookmark.where("id", "=", id).one())
    .pipe(Effect.map(Option.fromNullable));
});

const requireBookmarkEmoji = (emoji: string | null, ctx: { readonly orgId: string }) =>
  Option.fromNullable(emoji).pipe(
    Option.match({
      onNone: () => Effect.succeed<BookmarkEmojiKind>("none"),
      onSome: (key) =>
        requireWorkspaceReactionKey({ emoji: key, ctx }).pipe(
          Effect.map(({ kind }): BookmarkEmojiKind => kind),
        ),
    }),
  );

const bookmarkProperties = (row: BookmarkAnalyticsSource, emojiKind: BookmarkEmojiKind) => ({
  target_circle_id: row.teamId,
  bookmark_id: row.id,
  kind: row.kind,
  emoji_kind: emojiKind,
  in_folder: row.parentId !== null,
});

export const teamBookmarkServerMutators = {
  add: defineServerEffectMutator(
    AddTeamBookmarkArgsSchema,
    Effect.fn("teamBookmark.add.server")(function* ({ args, ctx }) {
      const analytics = yield* AnalyticsService;

      const emojiKind = yield* requireBookmarkEmoji(args.emoji, ctx);
      const existing = yield* findBookmark(args.id);

      yield* teamBookmarkClientMutators.add.effect({ args, ctx });

      const saved = yield* findBookmark(args.id);
      const added = Option.filter(saved, () => Option.isNone(existing));

      yield* Effect.transposeMapOption(saved, (bookmark) =>
        bindBookmarkReference({ ctx, bookmark }),
      );

      yield* Effect.transposeMapOption(added, (row) =>
        defer(
          analytics.sessionFromCtx(ctx, { circleId: row.teamId }).capture("circle_bookmark_added", {
            ...bookmarkProperties(row, emojiKind),
            $insert_id: `circle-bookmark-added-${row.id}`,
          }),
        ),
      );
    }),
  ),
  update: defineServerEffectMutator(
    UpdateTeamBookmarkArgsSchema,
    Effect.fn("teamBookmark.update.server")(function* ({ args, ctx }) {
      const analytics = yield* AnalyticsService;

      const emojiKind = yield* requireBookmarkEmoji(args.emoji, ctx);

      yield* teamBookmarkClientMutators.update.effect({ args, ctx });

      const updated = yield* findBookmark(args.id);

      yield* Effect.transposeMapOption(updated, (bookmark) =>
        bindBookmarkReference({ ctx, bookmark }),
      );
      yield* Effect.transposeMapOption(updated, (row) =>
        defer(
          analytics
            .sessionFromCtx(ctx, { circleId: row.teamId })
            .capture("circle_bookmark_updated", bookmarkProperties(row, emojiKind)),
        ),
      );
    }),
  ),
  move: defineServerEffectMutator(
    MoveTeamBookmarkArgsSchema,
    Effect.fn("teamBookmark.move.server")(function* ({ args, ctx }) {
      const analytics = yield* AnalyticsService;

      const before = yield* findBookmark(args.id);

      yield* teamBookmarkClientMutators.move.effect({ args, ctx });

      const after = yield* findBookmark(args.id);
      const moved = Option.all([before, after]).pipe(
        Option.filter(
          ([previous, next]) =>
            previous.parentId !== next.parentId || previous.position !== next.position,
        ),
        Option.map(([, next]) => next),
      );

      yield* Effect.transposeMapOption(moved, (row) =>
        defer(
          analytics.sessionFromCtx(ctx, { circleId: row.teamId }).capture("circle_bookmark_moved", {
            target_circle_id: row.teamId,
            bookmark_id: row.id,
            method: args.method,
            nested: row.parentId !== null,
          }),
        ),
      );
    }),
  ),
  remove: defineServerEffectMutator(
    RemoveTeamBookmarkArgsSchema,
    Effect.fn("teamBookmark.remove.server")(function* ({ args, ctx }) {
      const analytics = yield* AnalyticsService;

      yield* unbindBookmarkReferences({ ctx, bookmarkId: args.id });

      const removed = yield* teamBookmarkClientMutators.remove.effect({ args, ctx });

      yield* Effect.transposeMapOption(removed, ({ teamId, kind, removedIds }) =>
        defer(
          analytics.sessionFromCtx(ctx, { circleId: teamId }).capture("circle_bookmark_removed", {
            target_circle_id: teamId,
            bookmark_id: args.id,
            kind,
            removed_count: removedIds.length,
            $insert_id: `circle-bookmark-removed-${args.id}`,
          }),
        ),
      );
    }),
  ),
};

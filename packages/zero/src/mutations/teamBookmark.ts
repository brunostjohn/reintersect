import type { SessionCtx } from "#helpers/types";
import { TransactionService } from "@reintersect/effect/clientServices";
import {
  Cuid2Schema,
  ReactionKeyFromString,
  TEAM_BOOKMARK_LIMIT,
  TeamBookmarkEmojiSchema,
  TeamBookmarkHrefSchema,
  type TeamBookmarkKind,
  TeamBookmarkKindSchema,
  TeamBookmarkNameSchema,
} from "@reintersect/effect/schema";
import { Clock, Effect, Option, Schema } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import { InvalidArgumentException, NotAllowedException } from "#effect/errors";
import { findLockedAccessibleTeamById } from "#mutations/lockedEntities";
import { resolveAppendPosition, resolveBetweenPosition } from "#mutations/position";

export const AddTeamBookmarkArgsSchema = Schema.Struct({
  id: Cuid2Schema,
  teamId: Schema.String,
  parentId: Schema.NullOr(Cuid2Schema),
  kind: TeamBookmarkKindSchema,
  name: TeamBookmarkNameSchema,
  href: Schema.NullOr(TeamBookmarkHrefSchema),
  emoji: TeamBookmarkEmojiSchema,
  position: Schema.String,
});

export const UpdateTeamBookmarkArgsSchema = Schema.Struct({
  id: Cuid2Schema,
  name: TeamBookmarkNameSchema,
  href: Schema.NullOr(TeamBookmarkHrefSchema),
  emoji: TeamBookmarkEmojiSchema,
});

export const MoveTeamBookmarkArgsSchema = Schema.Struct({
  id: Cuid2Schema,
  parentId: Schema.NullOr(Cuid2Schema),
  position: Schema.String,
  beforeId: Schema.NullOr(Cuid2Schema),
  afterId: Schema.NullOr(Cuid2Schema),
  method: Schema.Literal("drag", "menu"),
});

export const RemoveTeamBookmarkArgsSchema = Schema.Struct({
  id: Cuid2Schema,
});

const findBookmark = Effect.fn("teamBookmark.find")(function* (id: string) {
  const tx = yield* TransactionService;

  return yield* tx
    .run(builder.teamBookmark.where("id", "=", id).one())
    .pipe(Effect.map(Option.fromNullable));
});

const findLockedAdminTeam = (ctx: SessionCtx, teamId: string) =>
  findLockedAccessibleTeamById({ teamId, ctx, access: "admin" }).pipe(
    Effect.catchTag("NoSuchElementException", () =>
      Effect.fail(
        new NotAllowedException({ message: "You can't manage bookmarks in this circle." }),
      ),
    ),
  );

const requireFolderInTeam = Effect.fn("teamBookmark.requireFolderInTeam")(function* (
  parentId: string,
  teamId: string,
) {
  const tx = yield* TransactionService;

  const folder = yield* tx.run(
    builder.teamBookmark
      .where("id", "=", parentId)
      .where("teamId", "=", teamId)
      .where("kind", "=", "folder")
      .one(),
  );

  yield* Effect.fail(
    new InvalidArgumentException({
      message: "Choose a folder in this circle.",
      argumentName: "parentId",
    }),
  ).pipe(Effect.when(() => folder === undefined));
});

const requireEmojiShape = (emoji: string | null) =>
  Effect.fail(
    new InvalidArgumentException({ message: "Choose a valid emoji.", argumentName: "emoji" }),
  ).pipe(
    Effect.when(
      () => emoji !== null && Option.isNone(Schema.decodeOption(ReactionKeyFromString)(emoji)),
    ),
  );

interface BookmarkShapeOptions {
  kind: TeamBookmarkKind;
  href: string | null;
  parentId: string | null;
}

const requireTopLevelFolder = (kind: TeamBookmarkKind, parentId: string | null) =>
  Effect.fail(
    new InvalidArgumentException({
      message: "Folders can't go inside other folders.",
      argumentName: "parentId",
    }),
  ).pipe(Effect.when(() => kind === "folder" && parentId !== null));

const requireBookmarkShape = ({ kind, href, parentId }: BookmarkShapeOptions) =>
  Effect.all(
    [
      Effect.fail(
        new InvalidArgumentException({
          message: "Add a web address for this bookmark.",
          argumentName: "href",
        }),
      ).pipe(Effect.when(() => kind === "link" && href === null)),
      Effect.fail(
        new InvalidArgumentException({
          message: "Folders don't have a web address.",
          argumentName: "href",
        }),
      ).pipe(Effect.when(() => kind === "folder" && href !== null)),
      requireTopLevelFolder(kind, parentId),
    ],
    { discard: true },
  );

const siblingsOf = (teamId: string, parentId: string | null) => {
  const inTeam = builder.teamBookmark.where("teamId", "=", teamId);
  const scoped =
    parentId === null
      ? inTeam.where("parentId", "IS", null)
      : inTeam.where("parentId", "=", parentId);

  return scoped.orderBy("position", "asc").orderBy("id", "asc");
};

export const teamBookmarkClientMutators = {
  add: defineEffectMutator(
    AddTeamBookmarkArgsSchema,
    Effect.fn("teamBookmark.add.client")(function* ({
      args: { id, teamId, parentId, kind, name, href, emoji, position },
      ctx,
    }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      const existing = yield* findBookmark(id);

      if (Option.isSome(existing)) return;

      yield* findLockedAdminTeam(ctx, teamId);
      yield* requireBookmarkShape({ kind, href, parentId });
      yield* requireEmojiShape(emoji);

      if (parentId !== null) yield* requireFolderInTeam(parentId, teamId);

      const all = yield* tx.run(builder.teamBookmark.where("teamId", "=", teamId));

      yield* Effect.fail(
        new NotAllowedException({
          message: `You can add up to ${TEAM_BOOKMARK_LIMIT} bookmarks in a circle.`,
        }),
      ).pipe(Effect.when(() => all.length >= TEAM_BOOKMARK_LIMIT));

      const siblings = yield* tx.run(siblingsOf(teamId, parentId));
      const last = siblings.at(-1);

      yield* tx.mutate.teamBookmark.insert({
        id,
        teamId,
        parentId,
        kind,
        name,
        href,
        emoji,
        position: resolveAppendPosition(last?.position ?? null, position),
        addedByMemberId: ctx.memberId,
        createdAt: now,
        updatedAt: now,
      });
    }),
  ),

  update: defineEffectMutator(
    UpdateTeamBookmarkArgsSchema,
    Effect.fn("teamBookmark.update.client")(function* ({ args: { id, name, href, emoji }, ctx }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      const row = yield* findBookmark(id);

      yield* Effect.transposeMapOption(row, ({ teamId, kind }) =>
        Effect.gen(function* () {
          yield* findLockedAdminTeam(ctx, teamId);
          yield* requireBookmarkShape({ kind, href, parentId: null });
          yield* requireEmojiShape(emoji);
          yield* tx.mutate.teamBookmark.update({ id, name, href, emoji, updatedAt: now });
        }),
      );
    }),
  ),

  move: defineEffectMutator(
    MoveTeamBookmarkArgsSchema,
    Effect.fn("teamBookmark.move.client")(function* ({
      args: { id, parentId, position, beforeId, afterId },
      ctx,
    }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      const row = yield* findBookmark(id);
      const neighbourPosition = Effect.fn("teamBookmark.neighbourPosition")(function* (
        neighbourId: string | null,
        teamId: string,
      ) {
        if (neighbourId === null) return null;

        const neighbour = yield* tx.run(builder.teamBookmark.where("id", "=", neighbourId).one());

        return neighbour?.teamId === teamId && (neighbour.parentId ?? null) === parentId
          ? neighbour.position
          : null;
      });

      yield* Effect.transposeMapOption(row, ({ teamId, kind }) =>
        Effect.gen(function* () {
          yield* findLockedAdminTeam(ctx, teamId);
          yield* requireTopLevelFolder(kind, parentId);
          yield* Effect.fail(
            new InvalidArgumentException({
              message: "A bookmark can't go inside itself.",
              argumentName: "parentId",
            }),
          ).pipe(Effect.when(() => parentId === id));

          if (parentId !== null) yield* requireFolderInTeam(parentId, teamId);

          const before = yield* neighbourPosition(beforeId, teamId);
          const after = yield* neighbourPosition(afterId, teamId);

          yield* tx.mutate.teamBookmark.update({
            id,
            parentId,
            position: resolveBetweenPosition(before, after, position),
            updatedAt: now,
          });
        }),
      );
    }),
  ),

  remove: defineEffectMutator(
    RemoveTeamBookmarkArgsSchema,
    Effect.fn("teamBookmark.remove.client")(function* ({ args: { id }, ctx }) {
      const tx = yield* TransactionService;

      const row = yield* findBookmark(id);

      return yield* Effect.transposeMapOption(row, ({ teamId, kind }) =>
        Effect.gen(function* () {
          yield* findLockedAdminTeam(ctx, teamId);

          const children = yield* tx.run(builder.teamBookmark.where("parentId", "=", id));
          const removedIds = [...children.map((child) => child.id), id];

          yield* Effect.forEach(
            removedIds,
            (removedId) => tx.mutate.teamBookmark.delete({ id: removedId }),
            { discard: true },
          );

          return { teamId, kind, removedIds };
        }),
      );
    }),
  ),
};

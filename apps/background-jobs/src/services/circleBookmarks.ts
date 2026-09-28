import { PrismaService } from "@reintersect/database";
import { CurrentUser } from "@reintersect/effect/services";
import { Array, Effect, Option } from "effect";
import { readableCircleWhere } from "#ai/tools/audience";

export interface CircleBookmarkLink {
  readonly id: string;
  readonly name: string;
  readonly href: string;
  readonly folder: string | null;
}

export interface CircleBookmarkRow {
  readonly id: string;
  readonly teamId: string;
  readonly parentId: string | null;
  readonly kind: "link" | "folder";
  readonly name: string;
  readonly href: string | null;
}

const BOOKMARK_SELECT = {
  id: true,
  teamId: true,
  parentId: true,
  kind: true,
  name: true,
  href: true,
} as const;

const BOOKMARK_ORDER = [{ position: "asc" as const }, { id: "asc" as const }];

const linkOf = (
  row: CircleBookmarkRow,
  folder: string | null,
): Option.Option<CircleBookmarkLink> =>
  row.kind === "link" && row.href !== null
    ? Option.some({ id: row.id, name: row.name, href: row.href, folder })
    : Option.none();

export const flattenCircleBookmarks = (
  rows: ReadonlyArray<CircleBookmarkRow>,
): ReadonlyArray<CircleBookmarkLink> => {
  const roots = Array.filter(rows, ({ parentId }) => parentId === null);

  return Array.flatMap(roots, (root) =>
    root.kind === "folder"
      ? Array.filterMap(
          Array.filter(rows, ({ parentId }) => parentId === root.id),
          (child) => linkOf(child, root.name),
        )
      : Option.toArray(linkOf(root, null)),
  );
};

export const loadTeamBookmarks = Effect.fn("circleBookmarks.loadTeamBookmarks")(function* (
  teamIds: ReadonlyArray<string>,
) {
  const db = yield* PrismaService;

  if (teamIds.length === 0) return new Map<string, ReadonlyArray<CircleBookmarkLink>>();

  const rows = yield* db.teamBookmark.findMany({
    where: { teamId: { in: [...teamIds] } },
    orderBy: BOOKMARK_ORDER,
    select: BOOKMARK_SELECT,
  });

  return new Map(
    Array.map(teamIds, (teamId) => [
      teamId,
      flattenCircleBookmarks(Array.filter(rows, (row) => row.teamId === teamId)),
    ]),
  );
});

export const loadAccessibleCircleBookmarks = Effect.fn("circleBookmarks.loadAccessible")(function* (
  teamId: string,
) {
  const db = yield* PrismaService;
  const currentUser = yield* CurrentUser;

  const circleWhere = yield* readableCircleWhere(currentUser);
  const circle = yield* db.team
    .findFirst({
      where: { id: teamId, ...circleWhere },
      select: { id: true, name: true, slug: true },
    })
    .pipe(Effect.map(Option.fromNullable));

  if (Option.isNone(circle)) return Option.none();

  const bookmarks = yield* loadTeamBookmarks([circle.value.id]);

  return Option.some({
    circle: circle.value,
    bookmarks: bookmarks.get(circle.value.id) ?? [],
  });
});

export const loadExecuteCircleId = Effect.fn("circleBookmarks.executeCircle")(function* (
  initiatedFromPostId: string,
) {
  const db = yield* PrismaService;
  const currentUser = yield* CurrentUser;

  const circleWhere = yield* readableCircleWhere(currentUser);

  return yield* db.teamMessageBoardPost
    .findFirst({
      where: { id: initiatedFromPostId, team: circleWhere },
      select: { teamId: true },
    })
    .pipe(Effect.map((post) => Option.fromNullable(post).pipe(Option.map(({ teamId }) => teamId))));
});

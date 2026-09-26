import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { getCirclePermalink } from "@reintersect/effect/schema";
import { CurrentUser } from "@reintersect/effect/services";
import { appUrl } from "@reintersect/effect/utils";
import { Array, Effect, Exit, Layer, Option, pipe } from "effect";
import { ToolExecutionFailedError } from "#ai/tools/lib";
import { ListCircleBookmarksLive } from "./listCircleBookmarks";

interface TeamWhere {
  readonly id: string;
  readonly orgId: string;
  readonly teamMembers: { readonly some: { readonly memberId: string } };
}

const circles = [
  { id: "design", name: "Design", slug: "design", orgId: "org-1", memberIds: ["member-1"] },
  { id: "finance", name: "Finance", slug: "finance", orgId: "org-1", memberIds: ["member-2"] },
];

const bookmarkRows = [
  {
    id: "b-root",
    teamId: "design",
    parentId: null,
    kind: "link",
    name: "Figma",
    href: "https://figma.com/file/1",
  },
  { id: "b-folder", teamId: "design", parentId: null, kind: "folder", name: "Specs", href: null },
  {
    id: "b-child",
    teamId: "design",
    parentId: "b-folder",
    kind: "link",
    name: "Roadmap",
    href: "https://linear.app/roadmap",
  },
  {
    id: "b-other",
    teamId: "finance",
    parentId: null,
    kind: "link",
    name: "Ledger",
    href: "https://ledger.example",
  },
] as const;

const TestLayer = Layer.mergeAll(
  Layer.succeed(PrismaService, {
    team: {
      findFirst: ({ where }: { where: TeamWhere }) =>
        Effect.succeed(
          pipe(
            Array.findFirst(
              circles,
              (circle) =>
                circle.id === where.id &&
                circle.orgId === where.orgId &&
                circle.memberIds.includes(where.teamMembers.some.memberId),
            ),
            Option.map(({ id, name, slug }) => ({ id, name, slug })),
            Option.getOrNull,
          ),
        ),
    },
    teamBookmark: {
      findMany: ({ where }: { where: { teamId: { in: ReadonlyArray<string> } } }) =>
        Effect.succeed(Array.filter(bookmarkRows, (row) => where.teamId.in.includes(row.teamId))),
    },
  } as never),
  Layer.succeed(CurrentUser, { memberId: "member-1", orgId: "org-1", userId: "user-1" }),
);

describe("ListCircleBookmarks", () => {
  it.effect("lists root links and folder links with the circle url", () =>
    Effect.gen(function* () {
      const result = yield* ListCircleBookmarksLive({ circleId: "design" });

      expect(result).toStrictEqual({
        circle: {
          id: "design",
          name: "Design",
          slug: "design",
          url: getCirclePermalink({ origin: appUrl, teamSlug: "design" }),
        },
        bookmarks: [
          { id: "b-root", name: "Figma", href: "https://figma.com/file/1", folder: null },
          { id: "b-child", name: "Roadmap", href: "https://linear.app/roadmap", folder: "Specs" },
        ],
      });
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("fails with a safe message for a circle the user cannot access", () =>
    Effect.gen(function* () {
      const exit = yield* ListCircleBookmarksLive({ circleId: "finance" }).pipe(Effect.exit);

      expect(exit).toStrictEqual(
        Exit.fail(
          new ToolExecutionFailedError({
            guidance: "That circle is not available to you.",
            message: "That circle is not available to you.",
          }),
        ),
      );
    }).pipe(Effect.provide(TestLayer)),
  );
});

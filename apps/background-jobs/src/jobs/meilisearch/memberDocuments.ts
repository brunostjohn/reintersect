import type { Prisma } from "@reintersect/database";
import { PrismaService } from "@reintersect/database";
import { S3Service } from "@reintersect/effect/services";
import { userDisplayName } from "@reintersect/effect/utils";
import { Array, Effect, Option, pipe } from "effect";
import { getNextReindexCursor, getReindexWhere, REINDEX_PAGE_SIZE } from "./reindexPage";

const MEMBER_SEARCH_SELECT = {
  createdAt: true,
  deactivated: true,
  id: true,
  organizationId: true,
  subtitle: true,
  userId: true,
  user: {
    select: { email: true, firstName: true, image: true, lastName: true, name: true },
  },
} as const;

type SearchMember = Prisma.MemberGetPayload<{ select: typeof MEMBER_SEARCH_SELECT }>;

const buildMemberDocuments = Effect.fn("meilisearch.buildMemberDocuments")(function* (
  members: ReadonlyArray<SearchMember>,
) {
  const { getFileIfKey } = yield* S3Service;

  const membersWithNames = pipe(
    members,
    Array.filterMap((member) =>
      Option.all({
        firstName: Option.fromNullable(member.user.firstName).pipe(
          Option.filter((name) => name.length > 0),
        ),
        lastName: Option.fromNullable(member.user.lastName).pipe(
          Option.filter((name) => name.length > 0),
        ),
      }).pipe(Option.map((names) => ({ member, ...names }))),
    ),
  );

  return yield* Effect.forEach(membersWithNames, ({ firstName, lastName, member }) =>
    getFileIfKey({ key: member.user.image }).pipe(
      Effect.map((avatar) => ({
        id: member.id,
        userId: member.userId,
        firstName,
        lastName,
        subtitle: member.subtitle ?? undefined,
        avatar,
        orgId: member.organizationId,
        createdAt: Math.floor(member.createdAt.getTime() / 1000),
        deactivated: member.deactivated,
        name: userDisplayName({ ...member.user, firstName, lastName }),
        email: member.user.email,
      })),
    ),
  );
});

export const loadUserMemberDocuments = Effect.fn("meilisearch.loadUserMemberDocuments")(function* (
  userId: string,
) {
  const db = yield* PrismaService;

  const members = yield* db.member.findMany({
    orderBy: { id: "asc" },
    where: { userId },
    select: MEMBER_SEARCH_SELECT,
  });

  return yield* buildMemberDocuments(members);
});

export const loadMemberDocumentsPage = Effect.fn("meilisearch.loadMemberDocumentsPage")(function* (
  cursor: Option.Option<string>,
) {
  const db = yield* PrismaService;

  const members = yield* db.member.findMany({
    orderBy: { id: "asc" },
    select: MEMBER_SEARCH_SELECT,
    take: REINDEX_PAGE_SIZE,
    where: getReindexWhere(cursor),
  });
  const documents = yield* buildMemberDocuments(members);

  return {
    documents,
    nextCursor: getNextReindexCursor(members),
    skipped: [],
  };
});

export const loadLiveMemberDocumentIds = Effect.fn("meilisearch.loadLiveMemberDocumentIds")(
  function* (documentIds: ReadonlyArray<string>) {
    const db = yield* PrismaService;

    const members = yield* db.member.findMany({
      select: {
        id: true,
        user: { select: { firstName: true, lastName: true } },
      },
      where: { id: { in: Array.fromIterable(documentIds) } },
    });

    return pipe(
      members,
      Array.filterMap(({ id, user }) =>
        Option.all({
          firstName: Option.fromNullable(user.firstName).pipe(
            Option.filter((name) => name.length > 0),
          ),
          lastName: Option.fromNullable(user.lastName).pipe(
            Option.filter((name) => name.length > 0),
          ),
        }).pipe(Option.map(() => id)),
      ),
    );
  },
);

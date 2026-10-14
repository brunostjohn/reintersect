import { invalidatePublicRecaps } from "@reintersect/background-jobs";
import { activeSessionMemberWhere, PrismaService } from "@reintersect/database";
import { NotAllowedError } from "@reintersect/effect/errors";
import { AnalyticsService } from "@reintersect/effect/services";
import { userDisplayName } from "@reintersect/effect/utils";
import { Array, DateTime, Effect, HashMap, Option, pipe, String } from "effect";
import { CurrentOrgAndMember } from "#middleware/definitions";

const WORKSPACE_ADMIN_ROLES = ["owner", "admin"];

const WORKSPACE_PUBLIC_RECAPS_PAGE_SIZE = 50;

const CURSOR_SEPARATOR = ".";

const requireWorkspaceAdmin = Effect.gen(function* () {
  const db = yield* PrismaService;
  const current = yield* CurrentOrgAndMember;

  const admin = yield* db.member.findFirst({
    where: {
      ...activeSessionMemberWhere({
        memberId: current.member.id,
        orgId: current.org.id,
        userId: current.user.id,
      }),
      role: { in: WORKSPACE_ADMIN_ROLES },
    },
    select: { id: true },
  });

  if (admin === null) {
    return yield* new NotAllowedError({
      message: "Only workspace owners and admins can manage public recaps",
    });
  }

  return current;
});

const sharedRecapsWhere = (organizationId: string) => ({
  organizationId,
  recapShareToken: { not: null },
  recapSharedAt: { not: null },
});

const afterCursor = (cursor: string) => {
  const [sharedAtMs, callId] = String.split(cursor, CURSOR_SEPARATOR);
  const sharedAt = new Date(Number(sharedAtMs));

  return {
    OR: [{ recapSharedAt: { lt: sharedAt } }, { recapSharedAt: sharedAt, id: { lt: callId } }],
  };
};

interface RecapCursorRow {
  readonly id: string;
  readonly recapSharedAt: Date | null;
}

const cursorOf = ({ id, recapSharedAt }: RecapCursorRow) =>
  Option.map(
    Option.fromNullable(recapSharedAt),
    (sharedAt) => `${sharedAt.getTime()}${CURSOR_SEPARATOR}${id}`,
  );

export interface WorkspacePublicRecapsPageOptions {
  readonly cursor?: string;
  readonly limit?: number;
}

export const listWorkspacePublicRecaps = Effect.fn("publicLinks.adminRecaps.list")(function* ({
  cursor,
  limit = WORKSPACE_PUBLIC_RECAPS_PAGE_SIZE,
}: WorkspacePublicRecapsPageOptions) {
  const db = yield* PrismaService;

  const { org, member } = yield* requireWorkspaceAdmin;
  const calls = yield* db.call.findMany({
    where: {
      ...sharedRecapsWhere(org.id),
      ...(cursor === undefined ? {} : afterCursor(cursor)),
    },
    orderBy: [{ recapSharedAt: "desc" }, { id: "desc" }],
    take: limit + 1,
    select: {
      id: true,
      title: true,
      recapShareToken: true,
      recapSharedAt: true,
      recapSharedById: true,
      team: {
        select: {
          name: true,
          emoji: true,
          teamMembers: { where: { memberId: member.id, disabled: false }, select: { id: true } },
        },
      },
    },
  });
  const page = Array.take(calls, limit);
  const sharers = yield* db.member.findMany({
    where: {
      organizationId: org.id,
      id: { in: Array.filterMap(page, (call) => Option.fromNullable(call.recapSharedById)) },
    },
    select: {
      id: true,
      user: {
        select: {
          name: true,
          firstName: true,
          lastName: true,
          image: true,
          imageTransformedAt: true,
        },
      },
    },
  });
  const sharersById = HashMap.fromIterable(
    Array.map(
      sharers,
      ({ id, user }) =>
        [
          id,
          {
            memberId: id,
            name: userDisplayName(user),
            image: user.image,
            imageTransformedAt: user.imageTransformedAt?.getTime() ?? null,
          },
        ] as const,
    ),
  );
  const recaps = Array.filterMap(
    page,
    ({ id, title, recapShareToken, recapSharedAt, recapSharedById, team }) =>
      Option.map(
        Option.all({
          token: Option.fromNullable(recapShareToken),
          sharedAt: Option.fromNullable(recapSharedAt),
        }),
        ({ token, sharedAt }) => ({
          callId: id,
          token,
          title,
          sharedAt: DateTime.unsafeFromDate(sharedAt),
          sharedBy: pipe(
            Option.fromNullable(recapSharedById),
            Option.flatMap((sharerId) => HashMap.get(sharersById, sharerId)),
            Option.getOrNull,
          ),
          circle: pipe(
            Option.fromNullable(team),
            Option.filter(({ teamMembers }) => Array.isNonEmptyArray(teamMembers)),
            Option.map(({ name, emoji }) => ({ name, emoji })),
            Option.getOrNull,
          ),
        }),
      ),
  );
  const nextCursor =
    calls.length > limit
      ? pipe(Array.last(page), Option.flatMap(cursorOf), Option.getOrNull)
      : null;

  return { recaps, nextCursor };
});

export const countWorkspacePublicLinks = Effect.gen(function* () {
  const db = yield* PrismaService;

  const { org } = yield* requireWorkspaceAdmin;

  return yield* Effect.all(
    {
      links: db.publicLink.count({ where: { organizationId: org.id } }),
      recaps: db.call.count({ where: sharedRecapsWhere(org.id) }),
    },
    { concurrency: "unbounded" },
  );
}).pipe(Effect.withSpan("publicLinks.adminRecaps.count"));

export const stopWorkspacePublicRecap = Effect.fn("publicLinks.adminRecaps.stop")(function* (
  callId: string,
) {
  const db = yield* PrismaService;
  const analytics = yield* AnalyticsService;

  const admin = yield* requireWorkspaceAdmin;
  const stopped = yield* db.call
    .update({
      where: { id: callId, organizationId: admin.org.id, NOT: { recapShareToken: null } },
      data: { recapShareToken: null, recapSharedAt: null, recapSharedById: null },
      select: { teamId: true },
    })
    .pipe(
      Effect.asSome,
      Effect.catchTag("PrismaRecordNotFoundError", () => Effect.succeedNone),
    );

  if (Option.isNone(stopped)) return;

  yield* analytics
    .sessionFromAuth(admin, { circleId: stopped.value.teamId ?? undefined })
    .capture("call_recap_unshared", { call_id: callId });
  yield* invalidatePublicRecaps({ callIds: [callId] });
});

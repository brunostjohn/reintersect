import type {
  ApplyRosterJoinOptions,
  ApplyRosterLeaveOptions,
  ApplyRosterProfileOptions,
  ApplyRosterSnapshotOptions,
  FreezeRosterOptions,
  RosterMember,
  RosterMemberKey,
  RosterSnapshotResult,
} from "./rosterTypes";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Array, Duration, Effect, HashMap, Option, Order, pipe } from "effect";
import { CONNECT_CHAT_PEER_KINDS } from "#schema/connect";

export const CONNECT_ROSTER_SYNC_JOB_OPTIONS = {
  attempts: 4,
  backoff: { type: "exponential", delay: 30_000, jitter: 0.2 },
} as const;

const ROSTER_SNAPSHOT_TRANSACTION_TIMEOUT = Duration.minutes(1);

const ROSTER_SYNC_RESTAMP_AFTER = Duration.hours(1);

const NOW_UTC = Prisma.sql`(now() AT TIME ZONE 'UTC')`;

const byExternalUserId = Order.mapInput(
  Order.string,
  ({ externalUserId }: RosterMember) => externalUserId,
);

const lockOpenRoster = Effect.fn("connect.roster.lockOpen")(function* (peerId: string) {
  const db = yield* PrismaService;

  yield* db.$queryRaw(
    Prisma.sql`SELECT pg_advisory_xact_lock(hashtextextended(${`connect-roster:${peerId}`}, 0)) IS NULL AS "locked"`,
  );

  const peer = yield* db.teamConnectionPeer.findUnique({
    where: { id: peerId },
    select: { rosterCount: true, rosterSyncedAt: true, rosterFrozenAt: true },
  });

  return Option.filter(Option.fromNullable(peer), ({ rosterFrozenAt }) => rosterFrozenAt === null);
});

const countedRosterMembers = (peerId: string) =>
  ({
    peerId,
    state: "present",
    isBot: false,
    forgottenAt: null,
  }) satisfies Prisma.ConnectChannelMemberWhereInput;

export const refreshRosterCount = Effect.fn("connect.roster.refreshCount")(function* (
  peerId: string,
) {
  const db = yield* PrismaService;

  const rosterCount = yield* db.connectChannelMember.count({ where: countedRosterMembers(peerId) });

  yield* db.teamConnectionPeer.updateMany({
    where: { id: peerId, rosterCount: { not: rosterCount } },
    data: { rosterCount },
  });
});

interface UpsertPresentOptions {
  readonly peerId: string;
  readonly members: ReadonlyArray<RosterMember>;
  readonly at: Date;
  readonly joinedAt: Date | null;
}

const upsertPresentSql = ({ peerId, members, at, joinedAt }: UpsertPresentOptions) => Prisma.sql`
  INSERT INTO "ConnectChannelMember" AS m (
    "id", "peerId", "externalUserId", "displayName", "avatarUrl", "isBot", "state", "joinedAt",
    "syncedAt", "createdAt", "updatedAt"
  )
  SELECT v.id, ${peerId}::text, v.external_user_id, v.display_name, v.avatar_url, v.is_bot,
    'present'::"ConnectChannelMemberState", ${joinedAt}::timestamp(3), ${at}::timestamp(3),
    ${NOW_UTC}, ${NOW_UTC}
  FROM unnest(
    ${Array.map(members, () => createId())}::text[],
    ${Array.map(members, ({ externalUserId }) => externalUserId)}::text[],
    ${Array.map(members, ({ displayName }) => displayName)}::text[],
    ${Array.map(members, ({ avatarUrl }) => avatarUrl)}::text[],
    ${Array.map(members, ({ isBot }) => isBot)}::boolean[]
  ) AS v(id, external_user_id, display_name, avatar_url, is_bot)
  ON CONFLICT ("peerId", "externalUserId") DO UPDATE SET
    "displayName" = CASE WHEN m."forgottenAt" IS NULL THEN EXCLUDED."displayName" ELSE m."displayName" END,
    "avatarUrl" = CASE WHEN m."forgottenAt" IS NULL THEN EXCLUDED."avatarUrl" ELSE m."avatarUrl" END,
    "isBot" = EXCLUDED."isBot",
    "state" = 'present'::"ConnectChannelMemberState",
    "joinedAt" = CASE WHEN m."state" = 'left' THEN EXCLUDED."syncedAt" ELSE m."joinedAt" END,
    "leftAt" = NULL,
    "syncedAt" = EXCLUDED."syncedAt",
    "updatedAt" = ${NOW_UTC}
  WHERE m."syncedAt" <= EXCLUDED."syncedAt"
    AND (
      m."state" <> 'present'
      OR m."isBot" <> EXCLUDED."isBot"
      OR (
        m."forgottenAt" IS NULL
        AND (
          m."displayName" <> EXCLUDED."displayName"
          OR m."avatarUrl" IS DISTINCT FROM EXCLUDED."avatarUrl"
        )
      )
    )
`;

interface MarkAbsentLeftOptions {
  readonly peerId: string;
  readonly externalUserIds: ReadonlyArray<string>;
  readonly syncedAt: Date;
}

const markAbsentLeftSql = ({ peerId, externalUserIds, syncedAt }: MarkAbsentLeftOptions) =>
  Prisma.sql`
    UPDATE "ConnectChannelMember" AS m
    SET "state" = 'left'::"ConnectChannelMemberState",
      "leftAt" = ${syncedAt}::timestamp(3),
      "syncedAt" = ${syncedAt}::timestamp(3),
      "updatedAt" = ${NOW_UTC}
    WHERE m."peerId" = ${peerId}
      AND m."state" = 'present'
      AND m."syncedAt" <= ${syncedAt}::timestamp(3)
      AND NOT EXISTS (
        SELECT 1 FROM unnest(${externalUserIds}::text[]) AS v(external_user_id)
        WHERE v.external_user_id = m."externalUserId"
      )
  `;

export const applyRosterSnapshot = Effect.fn("connect.roster.snapshot")(function* ({
  peerId,
  members,
  syncedAt,
}: ApplyRosterSnapshotOptions) {
  const db = yield* PrismaService;

  const unique = pipe(
    members,
    Array.map((member) => [member.externalUserId, member] as const),
    HashMap.fromIterable,
    HashMap.values,
    Array.fromIterable,
    Array.sort(byExternalUserId),
  );
  const present = { peerId, state: "present" } as const;

  yield* Effect.annotateCurrentSpan({
    "connect.peer_id": peerId,
    "connect.roster.members": unique.length,
  });

  return yield* db.$transaction(
    Effect.gen(function* () {
      const roster = yield* lockOpenRoster(peerId);
      const before = yield* db.connectChannelMember.count({ where: present });
      const current = Option.exists(
        roster,
        ({ rosterSyncedAt }) =>
          rosterSyncedAt === null || rosterSyncedAt.getTime() <= syncedAt.getTime(),
      );

      if (!current) return { present: before, joined: 0, left: 0 } satisfies RosterSnapshotResult;

      yield* db.$executeRaw(
        upsertPresentSql({ peerId, members: unique, at: syncedAt, joinedAt: null }),
      );

      const left = yield* db.$executeRaw(
        markAbsentLeftSql({
          peerId,
          externalUserIds: Array.map(unique, ({ externalUserId }) => externalUserId),
          syncedAt,
        }),
      );
      const after = yield* db.connectChannelMember.count({ where: present });
      const rosterCount = yield* db.connectChannelMember.count({
        where: countedRosterMembers(peerId),
      });

      const restamp = Option.exists(
        roster,
        (stored) =>
          stored.rosterCount !== rosterCount ||
          stored.rosterSyncedAt === null ||
          syncedAt.getTime() - stored.rosterSyncedAt.getTime() >=
            Duration.toMillis(ROSTER_SYNC_RESTAMP_AFTER),
      );

      yield* db.teamConnectionPeer
        .update({ where: { id: peerId }, data: { rosterCount, rosterSyncedAt: syncedAt } })
        .pipe(Effect.when(() => restamp));

      return {
        present: after,
        joined: after - before + left,
        left,
      } satisfies RosterSnapshotResult;
    }),
    { timeout: Duration.toMillis(ROSTER_SNAPSHOT_TRANSACTION_TIMEOUT) },
  );
});

export const applyRosterJoin = Effect.fn("connect.roster.join")(function* ({
  peerId,
  member,
  at,
}: ApplyRosterJoinOptions) {
  const db = yield* PrismaService;

  yield* db.$transaction(
    Effect.gen(function* () {
      const roster = yield* lockOpenRoster(peerId);

      if (Option.isNone(roster)) return;

      const changed = yield* db.$executeRaw(
        upsertPresentSql({ peerId, members: [member], at, joinedAt: at }),
      );

      yield* refreshRosterCount(peerId).pipe(Effect.when(() => changed > 0));
    }),
  );
});

export const applyRosterLeave = Effect.fn("connect.roster.leave")(function* ({
  peerId,
  externalUserId,
  at,
}: ApplyRosterLeaveOptions) {
  const db = yield* PrismaService;

  yield* db.$transaction(
    Effect.gen(function* () {
      const roster = yield* lockOpenRoster(peerId);

      if (Option.isNone(roster)) return;

      const { count } = yield* db.connectChannelMember.updateMany({
        where: { peerId, externalUserId, state: "present", syncedAt: { lte: at } },
        data: { state: "left", leftAt: at, syncedAt: at },
      });

      yield* refreshRosterCount(peerId).pipe(Effect.when(() => count > 0));
    }),
  );
});

export const applyRosterProfile = Effect.fn("connect.roster.profile")(function* ({
  peerId,
  member: { externalUserId, displayName, avatarUrl },
}: ApplyRosterProfileOptions) {
  const db = yield* PrismaService;

  yield* db.$executeRaw(Prisma.sql`
    UPDATE "ConnectChannelMember" AS m
    SET "displayName" = ${displayName}::text,
      "avatarUrl" = ${avatarUrl}::text,
      "updatedAt" = ${NOW_UTC}
    FROM "TeamConnectionPeer" AS p
    WHERE p."id" = m."peerId"
      AND p."rosterFrozenAt" IS NULL
      AND m."peerId" = ${peerId}
      AND m."externalUserId" = ${externalUserId}
      AND m."forgottenAt" IS NULL
      AND (
        m."displayName" <> ${displayName}::text
        OR m."avatarUrl" IS DISTINCT FROM ${avatarUrl}::text
      )
  `);
});

export const freezeRoster = Effect.fn("connect.roster.freeze")(function* ({
  peerId,
  at,
}: FreezeRosterOptions) {
  const db = yield* PrismaService;

  yield* db.teamConnectionPeer.updateMany({
    where: { id: peerId, kind: { in: [...CONNECT_CHAT_PEER_KINDS] }, rosterFrozenAt: null },
    data: { rosterFrozenAt: at },
  });
});

export const isOnRoster = Effect.fn("connect.roster.isOnRoster")(function* ({
  peerId,
  externalUserId,
}: RosterMemberKey) {
  const db = yield* PrismaService;

  const member = yield* db.connectChannelMember.findFirst({
    where: { peerId, externalUserId, state: "present" },
    select: { id: true },
  });

  return member !== null;
});

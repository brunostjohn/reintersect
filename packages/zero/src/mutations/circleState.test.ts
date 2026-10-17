import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { ALL_HANDS_TEAM_ID, BRUNO_MEMBER_ID, PrismaService } from "@reintersect/database";
import { deterministicUlid } from "@reintersect/database/ulid";
import { Effect, Exit, Option } from "effect";
import { createAllDbsLayer, runTransaction } from "#__test__/index";
import {
  adjustTeamHeadCounters,
  advanceReadState,
  advanceTeamHead,
  ensureMemberPresence,
  ensureTeamHead,
  ensureTeamMemberReadState,
  updateMemberPresence,
  updateTeamHead,
  updateTeamMemberReadState,
} from "#mutations/circleState";

const EARLY = deterministicUlid(Date.UTC(2020, 0, 1), "early");

const LEGACY = deterministicUlid(Date.UTC(2020, 1, 1), "legacy");

const LATER = deterministicUlid(Date.UTC(2020, 2, 1), "later");

const LEGACY_UPDATED_AT = new Date(Date.UTC(2020, 0, 1));

const IN_CALL_SINCE = new Date(Date.UTC(2020, 3, 1));

const seedLegacyHead = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.teamHead.deleteMany({ where: { id: ALL_HANDS_TEAM_ID } });

  return yield* db.team.update({
    where: { id: ALL_HANDS_TEAM_ID },
    data: {
      legacyLatestStreamEntryId: LEGACY,
      legacyLatestActivityId: null,
      legacyPostCount: 4,
      legacyEventCount: 6,
    },
    select: { createdAt: true },
  });
});

const seedLegacyReadState = Effect.gen(function* () {
  const db = yield* PrismaService;

  const membership = yield* db.teamMember.update({
    where: { teamId_memberId: { teamId: ALL_HANDS_TEAM_ID, memberId: BRUNO_MEMBER_ID } },
    data: {
      legacyChatReadEntryId: LEGACY,
      legacyLastSeenActivityId: LEGACY,
      updatedAt: LEGACY_UPDATED_AT,
    },
    select: { id: true },
  });

  yield* db.teamMemberReadState.deleteMany({ where: { id: membership.id } });

  return membership.id;
});

const seedLegacyPresence = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.memberPresence.deleteMany({ where: { id: BRUNO_MEMBER_ID } });
  yield* db.member.update({
    where: { id: BRUNO_MEMBER_ID },
    data: {
      legacyPresenceOverride: "idle",
      legacyPresenceOverrideUntil: null,
      legacyCustomStatusEmoji: "🌴",
      legacyCustomStatusText: "Away",
      legacyCustomStatusUntil: null,
      legacyInCallSince: IN_CALL_SINCE,
      updatedAt: LEGACY_UPDATED_AT,
    },
  });
});

describe("team head", () => {
  it.effect("creates the head from the legacy columns with the team's createdAt, once", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const team = yield* seedLegacyHead;

      const first = yield* runTransaction(ensureTeamHead(ALL_HANDS_TEAM_ID));

      yield* db.team.update({
        where: { id: ALL_HANDS_TEAM_ID },
        data: { legacyLatestStreamEntryId: LATER },
      });

      const second = yield* runTransaction(ensureTeamHead(ALL_HANDS_TEAM_ID));
      const missing = yield* runTransaction(ensureTeamHead(createId()));
      const head = yield* db.teamHead.findUniqueOrThrow({ where: { id: ALL_HANDS_TEAM_ID } });

      expect(Option.map(first, ({ latestStreamEntryId }) => latestStreamEntryId)).toStrictEqual(
        Option.some(LEGACY),
      );
      expect(Option.map(second, ({ latestStreamEntryId }) => latestStreamEntryId)).toStrictEqual(
        Option.some(LEGACY),
      );
      expect(Option.isNone(missing)).toBe(true);
      expect(head).toMatchObject({
        latestStreamEntryId: LEGACY,
        latestActivityId: null,
        postCount: 4,
        eventCount: 6,
        createdAt: team.createdAt,
      });
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("advances only forwards and writes nothing when no column moves", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seedLegacyHead;

      const activity = yield* runTransaction(
        advanceTeamHead({ teamId: ALL_HANDS_TEAM_ID, activityId: LATER }),
      );
      const afterActivity = yield* db.teamHead.findUniqueOrThrow({
        where: { id: ALL_HANDS_TEAM_ID },
      });
      const stale = yield* runTransaction(
        advanceTeamHead({ teamId: ALL_HANDS_TEAM_ID, streamEntryId: EARLY, activityId: EARLY }),
      );
      const afterStale = yield* db.teamHead.findUniqueOrThrow({
        where: { id: ALL_HANDS_TEAM_ID },
      });
      const missing = yield* runTransaction(
        advanceTeamHead({ teamId: createId(), streamEntryId: LATER }),
      );

      expect(activity).toBe(true);
      expect(afterActivity).toMatchObject({ latestStreamEntryId: LEGACY, latestActivityId: LATER });
      expect(stale).toBe(false);
      expect(afterStale).toStrictEqual(afterActivity);
      expect(missing).toBe(false);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("adjusts the counters and activity head like the old team counter write", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seedLegacyHead;

      const promoted = yield* runTransaction(
        adjustTeamHeadCounters({
          teamId: ALL_HANDS_TEAM_ID,
          postDelta: 1,
          eventDelta: 1,
          activityId: LATER,
        }),
      );
      const unchanged = yield* runTransaction(
        adjustTeamHeadCounters({
          teamId: ALL_HANDS_TEAM_ID,
          postDelta: 0,
          eventDelta: 0,
          activityId: EARLY,
        }),
      );

      yield* runTransaction(
        adjustTeamHeadCounters({ teamId: ALL_HANDS_TEAM_ID, postDelta: -10, eventDelta: -1 }),
      );

      const head = yield* db.teamHead.findUniqueOrThrow({ where: { id: ALL_HANDS_TEAM_ID } });
      const missing = yield* runTransaction(
        adjustTeamHeadCounters({ teamId: createId(), postDelta: 1, eventDelta: 1 }),
      ).pipe(Effect.exit);

      expect([promoted, unchanged]).toStrictEqual([true, false]);
      expect(head).toMatchObject({ postCount: 0, eventCount: 6, latestActivityId: LATER });
      expect(Exit.isFailure(missing)).toBe(true);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("moves the stream head back or clears it through the plain update", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seedLegacyHead;
      yield* runTransaction(updateTeamHead({ id: ALL_HANDS_TEAM_ID, latestStreamEntryId: null }));

      const head = yield* db.teamHead.findUniqueOrThrow({ where: { id: ALL_HANDS_TEAM_ID } });

      expect(head.latestStreamEntryId).toBeNull();
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});

describe("team member read state", () => {
  it.effect("creates the read state from the legacy watermarks and advances it forwards", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const id = yield* seedLegacyReadState;

      const ensured = yield* runTransaction(ensureTeamMemberReadState(id));
      const stale = yield* runTransaction(
        advanceReadState({ teamMemberId: id, chatReadEntryId: EARLY }),
      );
      const read = yield* runTransaction(
        advanceReadState({ teamMemberId: id, chatReadEntryId: LATER }),
      );
      const readState = yield* db.teamMemberReadState.findUniqueOrThrow({ where: { id } });

      expect(Option.map(ensured, ({ chatReadEntryId }) => chatReadEntryId)).toStrictEqual(
        Option.some(LEGACY),
      );
      expect([stale, read]).toStrictEqual([false, true]);
      expect(readState).toMatchObject({ chatReadEntryId: LATER, lastSeenActivityId: LEGACY });
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("sets a watermark directly through the plain update", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const id = yield* seedLegacyReadState;

      yield* runTransaction(updateTeamMemberReadState({ id, lastSeenActivityId: EARLY }));

      const readState = yield* db.teamMemberReadState.findUniqueOrThrow({ where: { id } });

      expect(readState).toMatchObject({ chatReadEntryId: LEGACY, lastSeenActivityId: EARLY });
      expect(readState.updatedAt.getTime()).toBeGreaterThan(LEGACY_UPDATED_AT.getTime());
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});

describe("member presence", () => {
  it.effect("creates the presence row from the legacy columns, then applies the patch", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seedLegacyPresence;

      const ensured = yield* runTransaction(ensureMemberPresence(BRUNO_MEMBER_ID));

      yield* runTransaction(
        updateMemberPresence({
          id: BRUNO_MEMBER_ID,
          customStatusEmoji: null,
          customStatusText: null,
          customStatusUntil: null,
        }),
      );

      const presence = yield* db.memberPresence.findUniqueOrThrow({
        where: { id: BRUNO_MEMBER_ID },
      });
      const member = yield* db.member.findUniqueOrThrow({
        where: { id: BRUNO_MEMBER_ID },
        select: { legacyCustomStatusText: true },
      });

      expect(Option.map(ensured, ({ customStatusText }) => customStatusText)).toStrictEqual(
        Option.some("Away"),
      );
      expect(presence).toMatchObject({
        presenceOverride: "idle",
        customStatusEmoji: null,
        customStatusText: null,
        inCallSince: IN_CALL_SINCE,
      });
      expect(member.legacyCustomStatusText).toBe("Away");
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});

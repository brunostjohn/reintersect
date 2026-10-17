import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
} from "@reintersect/database";
import {
  adjustTeamHeadCounters,
  advanceReadState,
  advanceTeamHead,
  chatReadThroughWhere,
  ensureMemberPresence,
  ensureMemberPresenceMany,
  ensureTeamHead,
  ensureTeamHeadMany,
  ensureTeamMemberReadState,
  presenceOverrideWhere,
  updateMemberPresenceMany,
  updateTeamHead,
  updateTeamMemberReadStateMany,
} from "@reintersect/database/turnState";
import { deterministicUlid } from "@reintersect/database/ulid";
import { Effect } from "effect";
import { createAllDbsLayer, rowCtid } from "#__test__/index";

const EARLY = deterministicUlid(Date.UTC(2020, 0, 1), "early");

const LEGACY = deterministicUlid(Date.UTC(2020, 1, 1), "legacy");

const LATER = deterministicUlid(Date.UTC(2020, 2, 1), "later");

const LEGACY_UPDATED_AT = new Date(Date.UTC(2020, 0, 1));

const OVERRIDE_UNTIL = new Date(Date.UTC(2030, 0, 1));

const IN_CALL_SINCE = new Date(Date.UTC(2020, 3, 1));

const seedLegacyHead = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.teamHead.deleteMany({ where: { id: ALL_HANDS_TEAM_ID } });

  return yield* db.team.update({
    where: { id: ALL_HANDS_TEAM_ID },
    data: {
      legacyLatestStreamEntryId: LEGACY,
      legacyLatestActivityId: LEGACY,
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
      legacyLastSeenActivityId: null,
      updatedAt: LEGACY_UPDATED_AT,
    },
    select: { id: true },
  });

  yield* db.teamMemberReadState.deleteMany({ where: { id: membership.id } });

  return membership.id;
});

const seedLegacyPresence = Effect.fn("test.seedLegacyPresence")(function* (memberId: string) {
  const db = yield* PrismaService;

  yield* db.memberPresence.deleteMany({ where: { id: memberId } });
  yield* db.member.update({
    where: { id: memberId },
    data: {
      legacyPresenceOverride: "dnd",
      legacyPresenceOverrideUntil: OVERRIDE_UNTIL,
      legacyCustomStatusEmoji: "🌴",
      legacyCustomStatusText: "Away",
      legacyCustomStatusUntil: null,
      legacyInCallSince: IN_CALL_SINCE,
      updatedAt: LEGACY_UPDATED_AT,
    },
  });
});

describe("team head", () => {
  it.effect("copies the legacy head and the team's createdAt without writing the team", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const team = yield* seedLegacyHead;
      const before = yield* rowCtid("Team", ALL_HANDS_TEAM_ID);

      const created = yield* ensureTeamHead(ALL_HANDS_TEAM_ID);
      const again = yield* ensureTeamHead(ALL_HANDS_TEAM_ID);
      const after = yield* rowCtid("Team", ALL_HANDS_TEAM_ID);
      const head = yield* db.teamHead.findUniqueOrThrow({ where: { id: ALL_HANDS_TEAM_ID } });

      expect(created).toBe(true);
      expect(again).toBe(false);
      expect(after).toBe(before);
      expect(head).toMatchObject({
        latestStreamEntryId: LEGACY,
        latestActivityId: LEGACY,
        postCount: 4,
        eventCount: 6,
        createdAt: team.createdAt,
      });
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("creates only the missing heads of a batch and ignores unknown ids", () =>
    Effect.gen(function* () {
      yield* seedLegacyHead;

      const created = yield* ensureTeamHeadMany([ALL_HANDS_TEAM_ID, createId()]);
      const repeated = yield* ensureTeamHeadMany([ALL_HANDS_TEAM_ID]);
      const empty = yield* ensureTeamHeadMany([]);

      expect(created).toBe(1);
      expect(repeated).toBe(0);
      expect(empty).toBe(0);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("advances each column only forwards and writes nothing when neither moves", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seedLegacyHead;

      const streamOnly = yield* advanceTeamHead({
        teamId: ALL_HANDS_TEAM_ID,
        streamEntryId: LATER,
      });
      const afterStream = yield* db.teamHead.findUniqueOrThrow({
        where: { id: ALL_HANDS_TEAM_ID },
      });
      const backwards = yield* advanceTeamHead({
        teamId: ALL_HANDS_TEAM_ID,
        streamEntryId: EARLY,
        activityId: EARLY,
      });
      const afterBackwards = yield* db.teamHead.findUniqueOrThrow({
        where: { id: ALL_HANDS_TEAM_ID },
      });
      const team = yield* db.team.findUniqueOrThrow({
        where: { id: ALL_HANDS_TEAM_ID },
        select: { legacyLatestStreamEntryId: true, legacyLatestActivityId: true },
      });

      expect(streamOnly).toBe(true);
      expect(afterStream).toMatchObject({ latestStreamEntryId: LATER, latestActivityId: LEGACY });
      expect(backwards).toBe(false);
      expect(afterBackwards).toStrictEqual(afterStream);
      expect(team).toStrictEqual({
        legacyLatestStreamEntryId: LEGACY,
        legacyLatestActivityId: LEGACY,
      });
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("adjusts the counters and activity head in one write, clamped and guarded", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seedLegacyHead;

      const promoted = yield* adjustTeamHeadCounters({
        teamId: ALL_HANDS_TEAM_ID,
        postDelta: 1,
        eventDelta: 1,
        activityId: LATER,
      });
      const afterPromote = yield* db.teamHead.findUniqueOrThrow({
        where: { id: ALL_HANDS_TEAM_ID },
      });
      const unchanged = yield* adjustTeamHeadCounters({
        teamId: ALL_HANDS_TEAM_ID,
        postDelta: 0,
        eventDelta: 0,
        activityId: EARLY,
      });
      const afterUnchanged = yield* db.teamHead.findUniqueOrThrow({
        where: { id: ALL_HANDS_TEAM_ID },
      });

      yield* adjustTeamHeadCounters({ teamId: ALL_HANDS_TEAM_ID, postDelta: -10, eventDelta: -1 });

      const clamped = yield* db.teamHead.findUniqueOrThrow({ where: { id: ALL_HANDS_TEAM_ID } });
      const team = yield* db.team.findUniqueOrThrow({
        where: { id: ALL_HANDS_TEAM_ID },
        select: { legacyPostCount: true, legacyEventCount: true },
      });

      expect(promoted).toBe(true);
      expect(afterPromote).toMatchObject({ postCount: 5, eventCount: 7, latestActivityId: LATER });
      expect(unchanged).toBe(false);
      expect(afterUnchanged).toStrictEqual(afterPromote);
      expect(clamped).toMatchObject({ postCount: 0, eventCount: 6, latestActivityId: LATER });
      expect(team).toStrictEqual({ legacyPostCount: 4, legacyEventCount: 6 });
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("sets the head back or to null through the plain update", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seedLegacyHead;

      const retreated = yield* updateTeamHead({
        teamId: ALL_HANDS_TEAM_ID,
        data: { latestStreamEntryId: EARLY },
      });
      const unmatched = yield* updateTeamHead({
        teamId: ALL_HANDS_TEAM_ID,
        where: { latestStreamEntryId: null },
        data: { latestStreamEntryId: LATER },
      });
      const head = yield* db.teamHead.findUniqueOrThrow({ where: { id: ALL_HANDS_TEAM_ID } });

      expect(retreated).toBe(1);
      expect(unmatched).toBe(0);
      expect(head).toMatchObject({ latestStreamEntryId: EARLY, latestActivityId: LEGACY });
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});

describe("team member read state", () => {
  it.effect("copies the legacy watermarks without writing the membership", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const id = yield* seedLegacyReadState;
      const before = yield* rowCtid("TeamMember", id);

      const created = yield* ensureTeamMemberReadState(id);
      const after = yield* rowCtid("TeamMember", id);
      const readState = yield* db.teamMemberReadState.findUniqueOrThrow({ where: { id } });

      expect(created).toBe(true);
      expect(after).toBe(before);
      expect(readState).toStrictEqual({
        id,
        chatReadEntryId: LEGACY,
        lastSeenActivityId: null,
        updatedAt: LEGACY_UPDATED_AT,
      });
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("advances the watermarks only forwards", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const id = yield* seedLegacyReadState;

      const seen = yield* advanceReadState({ teamMemberId: id, lastSeenActivityId: EARLY });
      const stale = yield* advanceReadState({ teamMemberId: id, chatReadEntryId: EARLY });
      const read = yield* advanceReadState({ teamMemberId: id, chatReadEntryId: LATER });
      const readState = yield* db.teamMemberReadState.findUniqueOrThrow({ where: { id } });

      expect([seen, stale, read]).toStrictEqual([true, false, true]);
      expect(readState).toMatchObject({ chatReadEntryId: LATER, lastSeenActivityId: EARLY });
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("applies a guarded bulk set after ensuring every row", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const id = yield* seedLegacyReadState;

      const unread = yield* updateTeamMemberReadStateMany({
        teamMemberIds: [id],
        where: { chatReadEntryId: null },
        data: { chatReadEntryId: LATER },
      });
      const set = yield* updateTeamMemberReadStateMany({
        teamMemberIds: [id],
        data: { chatReadEntryId: EARLY },
      });
      const empty = yield* updateTeamMemberReadStateMany({
        teamMemberIds: [],
        data: { chatReadEntryId: LATER },
      });
      const readState = yield* db.teamMemberReadState.findUniqueOrThrow({ where: { id } });

      expect([unread, set, empty]).toStrictEqual([0, 1, 0]);
      expect(readState.chatReadEntryId).toBe(EARLY);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});

describe("chat read-through filter", () => {
  it.effect("reads the watermark from the read-state row once it exists", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const id = yield* seedLegacyReadState;
      const readPastLegacy = () =>
        db.teamMember.findMany({
          where: { id, ...chatReadThroughWhere(LEGACY) },
          select: { id: true },
        });

      const before = yield* readPastLegacy();

      yield* updateTeamMemberReadStateMany({
        teamMemberIds: [id],
        data: { chatReadEntryId: EARLY },
      });

      const after = yield* readPastLegacy();

      expect(before).toStrictEqual([{ id }]);
      expect(after).toStrictEqual([]);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});

describe("member presence", () => {
  it.effect("copies the legacy status columns without writing the member", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seedLegacyPresence(BRUNO_MEMBER_ID);

      const before = yield* rowCtid("member", BRUNO_MEMBER_ID);
      const created = yield* ensureMemberPresence(BRUNO_MEMBER_ID);
      const after = yield* rowCtid("member", BRUNO_MEMBER_ID);
      const presence = yield* db.memberPresence.findUniqueOrThrow({
        where: { id: BRUNO_MEMBER_ID },
      });

      expect(created).toBe(true);
      expect(after).toBe(before);
      expect(presence).toStrictEqual({
        id: BRUNO_MEMBER_ID,
        presenceOverride: "dnd",
        presenceOverrideUntil: OVERRIDE_UNTIL,
        customStatusEmoji: "🌴",
        customStatusText: "Away",
        customStatusUntil: null,
        inCallSince: IN_CALL_SINCE,
        updatedAt: LEGACY_UPDATED_AT,
      });
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("runs a guarded bulk update over ensured rows", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seedLegacyPresence(BRUNO_MEMBER_ID);
      yield* seedLegacyPresence(FABIA_MEMBER_ID);
      yield* ensureMemberPresence(FABIA_MEMBER_ID);
      yield* db.memberPresence.update({
        where: { id: FABIA_MEMBER_ID },
        data: { inCallSince: null },
      });

      const left = yield* updateMemberPresenceMany({
        memberIds: [BRUNO_MEMBER_ID, FABIA_MEMBER_ID],
        where: { inCallSince: { not: null } },
        data: { inCallSince: null },
      });
      const created = yield* ensureMemberPresenceMany([BRUNO_MEMBER_ID, FABIA_MEMBER_ID]);
      const inCall = yield* db.memberPresence.count({
        where: { id: { in: [BRUNO_MEMBER_ID, FABIA_MEMBER_ID] }, inCallSince: { not: null } },
      });

      expect(left).toBe(1);
      expect(created).toBe(0);
      expect(inCall).toBe(0);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("filters the do-not-disturb override from the presence row before the legacy one", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seedLegacyPresence(BRUNO_MEMBER_ID);
      yield* seedLegacyPresence(FABIA_MEMBER_ID);
      yield* updateMemberPresenceMany({
        memberIds: [FABIA_MEMBER_ID],
        data: { presenceOverride: null },
      });

      const dnd = yield* db.member.findMany({
        where: {
          id: { in: [BRUNO_MEMBER_ID, FABIA_MEMBER_ID] },
          ...presenceOverrideWhere("dnd"),
        },
        select: { id: true, legacyPresenceOverride: true },
      });

      expect(dnd).toStrictEqual([{ id: BRUNO_MEMBER_ID, legacyPresenceOverride: "dnd" }]);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});

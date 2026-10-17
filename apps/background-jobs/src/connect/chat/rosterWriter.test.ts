import type { RosterMember } from "@reintersect/effect/services/connect";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import {
  applyRosterJoin,
  applyRosterLeave,
  applyRosterProfile,
  applyRosterSnapshot,
  freezeRoster,
  isOnRoster,
} from "@reintersect/effect/services/connect";
import { Array, Effect } from "effect";
import {
  connectTestLayer,
  HOST_PEER_ID,
  loadPeer,
  SLACK_PEER_ID,
  seedConnection,
} from "#connect/testFixtures";

const T0 = new Date("2026-10-04T10:00:00.000Z");
const T1 = new Date("2026-10-04T11:00:00.000Z");
const T2 = new Date("2026-10-04T12:00:00.000Z");

const person = (externalUserId: string, overrides: Partial<RosterMember> = {}): RosterMember => ({
  externalUserId,
  displayName: `Person ${externalUserId}`,
  avatarUrl: null,
  isBot: false,
  ...overrides,
});

const ADA = person("U0ADA", { displayName: "Ada", avatarUrl: "https://cdn.test/ada.png" });
const GRACE = person("U0GRACE", { displayName: "Grace" });
const LINUS = person("U0LINUS", { displayName: "Linus" });
const BOT = person("U0BOT", { displayName: "Reintersect", isBot: true });

const roster = Effect.gen(function* () {
  const db = yield* PrismaService;

  return yield* db.connectChannelMember.findMany({
    where: { peerId: SLACK_PEER_ID },
    orderBy: { externalUserId: "asc" },
    select: {
      externalUserId: true,
      displayName: true,
      avatarUrl: true,
      isBot: true,
      state: true,
      joinedAt: true,
      leftAt: true,
      syncedAt: true,
    },
  });
});

const states = Effect.map(
  roster,
  Array.map(({ externalUserId, state }) => `${externalUserId}:${state}`),
);

const stamps = Effect.gen(function* () {
  const db = yield* PrismaService;

  const rows = yield* db.connectChannelMember.findMany({
    where: { peerId: SLACK_PEER_ID },
    orderBy: { externalUserId: "asc" },
    select: { externalUserId: true, updatedAt: true },
  });

  return Array.map(rows, ({ externalUserId, updatedAt }) => [externalUserId, updatedAt] as const);
});

const forget = (externalUserId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.connectChannelMember.update({
      where: { peerId_externalUserId: { peerId: SLACK_PEER_ID, externalUserId } },
      data: { forgottenAt: T0, displayName: "Forgotten", avatarUrl: null },
    }),
  );

const snapshot = (members: Array.NonEmptyReadonlyArray<RosterMember>, syncedAt: Date) =>
  applyRosterSnapshot({ peerId: SLACK_PEER_ID, members, syncedAt });

describe("applyRosterSnapshot", () => {
  it.effect("writes the first roster, counts people without bots and stamps the sync", () =>
    Effect.gen(function* () {
      yield* seedConnection;

      const result = yield* snapshot([GRACE, ADA, BOT, ADA], T0);

      expect(result).toStrictEqual({ present: 3, joined: 3, left: 0 });
      expect(yield* roster).toStrictEqual([
        { ...ADA, state: "present", joinedAt: null, leftAt: null, syncedAt: T0 },
        { ...BOT, state: "present", joinedAt: null, leftAt: null, syncedAt: T0 },
        { ...GRACE, state: "present", joinedAt: null, leftAt: null, syncedAt: T0 },
      ]);
      expect(yield* loadPeer(SLACK_PEER_ID)).toMatchObject({
        rosterCount: 2,
        rosterSyncedAt: T0,
        rosterFrozenAt: null,
      });
    }).pipe(Effect.provide(connectTestLayer)),
  );

  it.effect("diffs a later snapshot: joins, leaves, rejoins and profile changes", () =>
    Effect.gen(function* () {
      yield* seedConnection;
      yield* snapshot([ADA, GRACE, BOT], T0);
      yield* snapshot([ADA, BOT], T1);

      const result = yield* snapshot(
        [{ ...ADA, displayName: "Ada Lovelace", avatarUrl: null }, GRACE, LINUS, BOT],
        T2,
      );

      expect(result).toStrictEqual({ present: 4, joined: 2, left: 0 });
      expect(yield* roster).toStrictEqual([
        {
          ...ADA,
          displayName: "Ada Lovelace",
          avatarUrl: null,
          state: "present",
          joinedAt: null,
          leftAt: null,
          syncedAt: T2,
        },
        { ...BOT, state: "present", joinedAt: null, leftAt: null, syncedAt: T0 },
        { ...GRACE, state: "present", joinedAt: T2, leftAt: null, syncedAt: T2 },
        { ...LINUS, state: "present", joinedAt: null, leftAt: null, syncedAt: T2 },
      ]);
      expect((yield* loadPeer(SLACK_PEER_ID)).rosterCount).toBe(3);
    }).pipe(Effect.provide(connectTestLayer)),
  );

  it.effect("marks people missing from the snapshot as left and leaves unchanged rows alone", () =>
    Effect.gen(function* () {
      yield* seedConnection;
      yield* snapshot([ADA, GRACE, LINUS], T0);

      const before = yield* stamps;
      const result = yield* snapshot([ADA, LINUS], T1);
      const after = yield* stamps;

      expect(result).toStrictEqual({ present: 2, joined: 0, left: 1 });
      expect(yield* roster).toMatchObject([
        { externalUserId: ADA.externalUserId, state: "present", syncedAt: T0 },
        { externalUserId: GRACE.externalUserId, state: "left", leftAt: T1, syncedAt: T1 },
        { externalUserId: LINUS.externalUserId, state: "present", syncedAt: T0 },
      ]);
      expect([after[0], after[2]]).toStrictEqual([before[0], before[2]]);
      expect((yield* loadPeer(SLACK_PEER_ID)).rosterCount).toBe(2);
    }).pipe(Effect.provide(connectTestLayer)),
  );

  it.effect("moves a forgotten person in and out without restoring their name", () =>
    Effect.gen(function* () {
      yield* seedConnection;
      yield* snapshot([ADA, GRACE, LINUS], T0);
      yield* forget(ADA.externalUserId);
      yield* forget(GRACE.externalUserId);

      const result = yield* snapshot([ADA, LINUS], T1);

      expect(result).toStrictEqual({ present: 2, joined: 0, left: 1 });
      expect(yield* roster).toMatchObject([
        {
          externalUserId: ADA.externalUserId,
          state: "present",
          displayName: "Forgotten",
          avatarUrl: null,
        },
        { externalUserId: GRACE.externalUserId, state: "left", leftAt: T1 },
        { externalUserId: LINUS.externalUserId, state: "present" },
      ]);
      expect((yield* loadPeer(SLACK_PEER_ID)).rosterCount).toBe(1);

      const back = yield* snapshot([{ ...ADA, displayName: "Ada Lovelace" }, GRACE, LINUS], T2);

      expect(back).toStrictEqual({ present: 3, joined: 1, left: 0 });
      expect(yield* roster).toMatchObject([
        { externalUserId: ADA.externalUserId, state: "present", displayName: "Forgotten" },
        {
          externalUserId: GRACE.externalUserId,
          state: "present",
          displayName: "Forgotten",
          joinedAt: T2,
        },
        { externalUserId: LINUS.externalUserId, state: "present" },
      ]);
      expect((yield* loadPeer(SLACK_PEER_ID)).rosterCount).toBe(1);
    }).pipe(Effect.provide(connectTestLayer)),
  );

  it.effect("keeps what a newer event said when an older snapshot lands late", () =>
    Effect.gen(function* () {
      yield* seedConnection;
      yield* snapshot([ADA, GRACE], T0);
      yield* applyRosterLeave({
        peerId: SLACK_PEER_ID,
        externalUserId: ADA.externalUserId,
        at: T2,
      });
      yield* applyRosterJoin({ peerId: SLACK_PEER_ID, member: LINUS, at: T2 });

      const result = yield* snapshot([ADA, GRACE], T1);

      expect(result).toStrictEqual({ present: 2, joined: 0, left: 0 });
      expect(yield* states).toStrictEqual(["U0ADA:left", "U0GRACE:present", "U0LINUS:present"]);
    }).pipe(Effect.provide(connectTestLayer)),
  );

  it.effect("ignores a snapshot older than the last applied one", () =>
    Effect.gen(function* () {
      yield* seedConnection;
      yield* snapshot([ADA, GRACE], T1);

      const result = yield* snapshot([LINUS], T0);

      expect(result).toStrictEqual({ present: 2, joined: 0, left: 0 });
      expect(yield* states).toStrictEqual(["U0ADA:present", "U0GRACE:present"]);
      expect((yield* loadPeer(SLACK_PEER_ID)).rosterSyncedAt).toStrictEqual(T1);
    }).pipe(Effect.provide(connectTestLayer)),
  );

  it.effect("restamps the peer only when the count moves or the stamp is an hour old", () =>
    Effect.gen(function* () {
      const minutesAfterT0 = (minutes: number) => new Date(T0.getTime() + minutes * 60_000);

      yield* seedConnection;
      yield* snapshot([ADA, GRACE], T0);

      const stamped = yield* loadPeer(SLACK_PEER_ID);

      yield* snapshot([GRACE, ADA], minutesAfterT0(10));
      yield* snapshot([ADA, GRACE, BOT], minutesAfterT0(20));

      expect(yield* loadPeer(SLACK_PEER_ID)).toStrictEqual(stamped);

      yield* snapshot([ADA, GRACE, LINUS], minutesAfterT0(30));

      expect(yield* loadPeer(SLACK_PEER_ID)).toMatchObject({
        rosterCount: 3,
        rosterSyncedAt: minutesAfterT0(30),
      });

      yield* snapshot([ADA, GRACE, LINUS], minutesAfterT0(90));

      expect(yield* loadPeer(SLACK_PEER_ID)).toMatchObject({
        rosterCount: 3,
        rosterSyncedAt: minutesAfterT0(90),
      });
    }).pipe(Effect.provide(connectTestLayer)),
  );
});

describe("single roster writes", () => {
  it.effect("adds a joiner, takes a leaver out and keeps the people count current", () =>
    Effect.gen(function* () {
      yield* seedConnection;
      yield* snapshot([ADA, BOT], T0);

      yield* applyRosterJoin({ peerId: SLACK_PEER_ID, member: GRACE, at: T1 });
      yield* applyRosterJoin({ peerId: SLACK_PEER_ID, member: GRACE, at: T1 });

      expect((yield* loadPeer(SLACK_PEER_ID)).rosterCount).toBe(2);

      yield* applyRosterLeave({
        peerId: SLACK_PEER_ID,
        externalUserId: ADA.externalUserId,
        at: T2,
      });

      expect(yield* roster).toMatchObject([
        { externalUserId: ADA.externalUserId, state: "left", leftAt: T2, syncedAt: T2 },
        { externalUserId: BOT.externalUserId, state: "present" },
        { externalUserId: GRACE.externalUserId, state: "present", joinedAt: T1, syncedAt: T1 },
      ]);
      expect((yield* loadPeer(SLACK_PEER_ID)).rosterCount).toBe(1);
    }).pipe(Effect.provide(connectTestLayer)),
  );

  it.effect("brings a leaver back with a fresh join time", () =>
    Effect.gen(function* () {
      yield* seedConnection;
      yield* applyRosterJoin({ peerId: SLACK_PEER_ID, member: ADA, at: T0 });
      yield* applyRosterLeave({
        peerId: SLACK_PEER_ID,
        externalUserId: ADA.externalUserId,
        at: T1,
      });
      yield* applyRosterJoin({ peerId: SLACK_PEER_ID, member: ADA, at: T2 });

      expect(yield* roster).toMatchObject([
        { externalUserId: ADA.externalUserId, state: "present", joinedAt: T2, leftAt: null },
      ]);
      expect((yield* loadPeer(SLACK_PEER_ID)).rosterCount).toBe(1);
    }).pipe(Effect.provide(connectTestLayer)),
  );

  it.effect("drops a join or leave older than what the row already knows", () =>
    Effect.gen(function* () {
      yield* seedConnection;
      yield* applyRosterJoin({ peerId: SLACK_PEER_ID, member: ADA, at: T1 });
      yield* applyRosterLeave({
        peerId: SLACK_PEER_ID,
        externalUserId: ADA.externalUserId,
        at: T0,
      });

      expect(yield* states).toStrictEqual(["U0ADA:present"]);

      yield* applyRosterLeave({
        peerId: SLACK_PEER_ID,
        externalUserId: ADA.externalUserId,
        at: T2,
      });
      yield* applyRosterJoin({ peerId: SLACK_PEER_ID, member: ADA, at: T1 });

      expect(yield* states).toStrictEqual(["U0ADA:left"]);
    }).pipe(Effect.provide(connectTestLayer)),
  );

  it.effect("renames a person without changing membership, and skips a forgotten one", () =>
    Effect.gen(function* () {
      yield* seedConnection;
      yield* snapshot([ADA, GRACE], T0);
      yield* forget(GRACE.externalUserId);

      const before = yield* stamps;

      yield* applyRosterProfile({ peerId: SLACK_PEER_ID, member: ADA });

      expect(yield* stamps).toStrictEqual(before);

      yield* applyRosterProfile({
        peerId: SLACK_PEER_ID,
        member: { externalUserId: ADA.externalUserId, displayName: "Countess", avatarUrl: null },
      });
      yield* applyRosterProfile({
        peerId: SLACK_PEER_ID,
        member: { ...GRACE, displayName: "Grace Hopper" },
      });
      yield* applyRosterProfile({ peerId: SLACK_PEER_ID, member: LINUS });

      expect(yield* roster).toMatchObject([
        {
          externalUserId: ADA.externalUserId,
          displayName: "Countess",
          avatarUrl: null,
          state: "present",
          syncedAt: T0,
        },
        { externalUserId: GRACE.externalUserId, displayName: "Forgotten", state: "present" },
      ]);
    }).pipe(Effect.provide(connectTestLayer)),
  );
});

describe("freezeRoster", () => {
  it.effect("freezes once, after which every write is ignored and the gate still answers", () =>
    Effect.gen(function* () {
      yield* seedConnection;
      yield* snapshot([ADA, GRACE], T0);
      yield* forget(GRACE.externalUserId);
      yield* freezeRoster({ peerId: SLACK_PEER_ID, at: T1 });
      yield* freezeRoster({ peerId: SLACK_PEER_ID, at: T2 });

      const before = yield* roster;
      const result = yield* snapshot([LINUS], T2);

      yield* applyRosterJoin({ peerId: SLACK_PEER_ID, member: LINUS, at: T2 });
      yield* applyRosterLeave({
        peerId: SLACK_PEER_ID,
        externalUserId: ADA.externalUserId,
        at: T2,
      });
      yield* applyRosterProfile({
        peerId: SLACK_PEER_ID,
        member: { ...ADA, displayName: "Later" },
      });

      expect(result).toStrictEqual({ present: 2, joined: 0, left: 0 });
      expect(yield* roster).toStrictEqual(before);
      expect(yield* loadPeer(SLACK_PEER_ID)).toMatchObject({
        rosterSyncedAt: T0,
        rosterFrozenAt: T1,
      });
      expect(
        yield* Effect.forEach([ADA, GRACE, LINUS], ({ externalUserId }) =>
          isOnRoster({ peerId: SLACK_PEER_ID, externalUserId }),
        ),
      ).toStrictEqual([true, true, false]);
    }).pipe(Effect.provide(connectTestLayer)),
  );

  it.effect("leaves a Reintersect peer alone", () =>
    Effect.gen(function* () {
      yield* seedConnection;
      yield* freezeRoster({ peerId: HOST_PEER_ID, at: T1 });

      expect((yield* loadPeer(HOST_PEER_ID)).rosterFrozenAt).toBeNull();
    }).pipe(Effect.provide(connectTestLayer)),
  );
});

describe("isOnRoster", () => {
  it.effect("answers for present people, forgotten or not, never for leavers or strangers", () =>
    Effect.gen(function* () {
      yield* seedConnection;
      yield* snapshot([ADA, GRACE, LINUS], T0);
      yield* forget(GRACE.externalUserId);
      yield* forget(LINUS.externalUserId);
      yield* applyRosterLeave({
        peerId: SLACK_PEER_ID,
        externalUserId: LINUS.externalUserId,
        at: T1,
      });

      expect(
        yield* Effect.forEach([ADA, GRACE, LINUS, BOT], ({ externalUserId }) =>
          isOnRoster({ peerId: SLACK_PEER_ID, externalUserId }),
        ),
      ).toStrictEqual([true, true, false, false]);

      yield* applyRosterJoin({ peerId: SLACK_PEER_ID, member: LINUS, at: T2 });

      expect(
        yield* isOnRoster({ peerId: SLACK_PEER_ID, externalUserId: LINUS.externalUserId }),
      ).toBe(true);
      expect(yield* roster).toMatchObject([
        { externalUserId: ADA.externalUserId },
        { externalUserId: GRACE.externalUserId },
        { externalUserId: LINUS.externalUserId, state: "present", displayName: "Forgotten" },
      ]);
      expect(yield* isOnRoster({ peerId: HOST_PEER_ID, externalUserId: ADA.externalUserId })).toBe(
        false,
      );
    }).pipe(Effect.provide(connectTestLayer)),
  );
});

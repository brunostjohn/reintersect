import type { MemoryScope, MemorySubject } from "#schema/index";
import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  FRENS_TEAM_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect } from "effect";
import { COUNTERPART_PROMISE_TAG } from "#store/counterpartTags";
import { CALL_NOTE_TAG } from "#store/rows";
import { upcomingMemories } from "./timeline";

const BRUNO: MemorySubject = {
  memberId: BRUNO_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: BRUNO_USER_ID,
};

const FABIA: MemorySubject = {
  memberId: FABIA_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: FABIA_USER_ID,
};

const MEMBER_SCOPE: MemoryScope = {
  kind: "member",
  organizationId: REINTERSECT_ORG_ID,
  memberId: BRUNO_MEMBER_ID,
};

const MEMBER_SCOPE_KEY = `member:${BRUNO_MEMBER_ID}`;

const NOW = new Date("2026-09-15T04:30:00.000Z");

const day = (date: string) => new Date(`${date}T00:00:00.000Z`);

const testLayer = createAllDbsLayer({ seed: true });

interface SeedMemoryOptions {
  readonly dueAt?: Date;
  readonly id: string;
  readonly salience?: "core" | "useful" | "detail";
  readonly text: string;
  readonly validUntil?: Date;
}

const seedMemory = Effect.fn("timeline.test.seedMemory")(function* ({
  dueAt,
  id,
  salience = "useful",
  text,
  validUntil,
}: SeedMemoryOptions) {
  const db = yield* PrismaService;

  return yield* db.agentMemory.create({
    data: {
      id,
      organizationId: REINTERSECT_ORG_ID,
      scopeKind: "member",
      scopeKey: MEMBER_SCOPE_KEY,
      memberId: BRUNO_MEMBER_ID,
      kind: "commitment",
      text,
      salience,
      contentHash: id,
      dueAt: dueAt ?? null,
      validUntil: validUntil ?? null,
      extractionVersion: "test",
    },
    select: { id: true },
  });
});

const circleScope = (teamId: string): MemoryScope => ({
  kind: "circle",
  organizationId: REINTERSECT_ORG_ID,
  teamId,
});

const TWIN_TEXT = "Bruno St John reviews the mirrored circle rollout on 16 September 2026.";

const seedCircleTwin = Effect.fn("timeline.test.seedCircleTwin")(function* (
  id: string,
  teamId: string,
) {
  const db = yield* PrismaService;

  yield* db.agentMemory.create({
    data: {
      id,
      organizationId: REINTERSECT_ORG_ID,
      scopeKind: "circle",
      scopeKey: `circle:${teamId}`,
      teamId,
      kind: "commitment",
      text: TWIN_TEXT,
      salience: "useful",
      contentHash: id,
      dueAt: day("2026-09-16"),
      extractionVersion: "test",
    },
    select: { id: true },
  });
});

const DUE_TODAY_ID = "mem0timelineduetoday0001";
const DUE_EDGE_ID = "mem0timelineduedgeday003";
const DUE_OUTSIDE_ID = "mem0timelineduedgeday004";
const DUE_PAST_ID = "mem0timelineduepastday01";
const EXPIRING_EDGE_ID = "mem0timelineexpiring0007";
const EXPIRING_OUTSIDE_ID = "mem0timelineexpiring0008";
const EXPIRING_DETAIL_ID = "mem0timelineexpiringdet0";

const seedWindow = Effect.all(
  [
    seedMemory({
      id: DUE_TODAY_ID,
      text: "Bruno St John sends the board update on 15 September 2026.",
      dueAt: day("2026-09-15"),
    }),
    seedMemory({
      id: DUE_EDGE_ID,
      text: "Bruno St John ships the memory rewrite on 18 September 2026.",
      dueAt: day("2026-09-18"),
    }),
    seedMemory({
      id: DUE_OUTSIDE_ID,
      text: "Bruno St John renews the domain on 19 September 2026.",
      dueAt: day("2026-09-19"),
    }),
    seedMemory({
      id: DUE_PAST_ID,
      text: "Bruno St John filed the expenses on 14 September 2026.",
      dueAt: day("2026-09-14"),
    }),
    seedMemory({
      id: EXPIRING_EDGE_ID,
      text: "Bruno St John is on support rotation until 22 September 2026.",
      salience: "core",
      validUntil: day("2026-09-22"),
    }),
    seedMemory({
      id: EXPIRING_OUTSIDE_ID,
      text: "Bruno St John runs the release train until 23 September 2026.",
      salience: "core",
      validUntil: day("2026-09-23"),
    }),
    seedMemory({
      id: EXPIRING_DETAIL_ID,
      text: "Bruno St John holds the pager until 17 September 2026.",
      salience: "detail",
      validUntil: day("2026-09-17"),
    }),
  ],
  { concurrency: 1 },
);

const upcomingFor = (subject: MemorySubject) =>
  upcomingMemories({ now: NOW, scopes: [MEMBER_SCOPE], subject, timeZone: "UTC" });

describe("upcomingMemories", () => {
  it.effect(
    "keeps the dates inside both windows and leaves out the ones outside them or no longer current",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedWindow;

        const upcoming = yield* upcomingFor(BRUNO);

        expect(upcoming.due.map(({ id }) => id)).toStrictEqual([DUE_TODAY_ID, DUE_EDGE_ID]);
        expect(upcoming.due[0]?.date).toBe("2026-09-15");
        expect(upcoming.due[1]?.date).toBe("2026-09-18");
        expect(upcoming.due[0]?.kind).toBe("commitment");
        expect(upcoming.expiring.map(({ id }) => id)).toStrictEqual([EXPIRING_EDGE_ID]);
        expect(upcoming.expiring[0]?.date).toBe("2026-09-22");

        yield* db.agentMemory.update({ where: { id: DUE_TODAY_ID }, data: { forgottenAt: NOW } });

        const forgotten = yield* upcomingFor(BRUNO);

        expect(forgotten.due.map(({ id }) => id)).toStrictEqual([DUE_EDGE_ID]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "drops a commitment once it was kept",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedWindow;
        yield* db.agentMemory.update({ where: { id: DUE_EDGE_ID }, data: { keptAt: NOW } });

        const upcoming = yield* upcomingFor(BRUNO);

        expect(upcoming.due.map(({ id }) => id)).toStrictEqual([DUE_TODAY_ID]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "reads the window from the member's own day",
    () =>
      Effect.gen(function* () {
        yield* seedWindow;

        const westOfUtc = yield* upcomingMemories({
          now: NOW,
          scopes: [MEMBER_SCOPE],
          subject: BRUNO,
          timeZone: "America/Los_Angeles",
        });

        expect(westOfUtc.due.map(({ id }) => id)).toStrictEqual([DUE_PAST_ID, DUE_TODAY_ID]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "never serves a dated memory the subject cannot read, and asks nothing without a scope",
    () =>
      Effect.gen(function* () {
        yield* seedWindow;

        const owner = yield* upcomingFor(BRUNO);
        const other = yield* upcomingFor(FABIA);
        const scopeless = yield* upcomingMemories({
          now: NOW,
          scopes: [],
          subject: BRUNO,
          timeZone: "UTC",
        });

        expect(owner.due.length).toBeGreaterThan(0);
        expect(other.due).toStrictEqual([]);
        expect(other.expiring).toStrictEqual([]);
        expect(scopeless).toStrictEqual({ due: [], expiring: [] });
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "collapses the same memory mirrored into two circles the reader belongs to",
    () =>
      Effect.gen(function* () {
        yield* seedCircleTwin("mem0timelinetwinallhands", ALL_HANDS_TEAM_ID);
        yield* seedCircleTwin("mem0timelinetwinfrens001", FRENS_TEAM_ID);

        const upcoming = yield* upcomingMemories({
          now: NOW,
          scopes: [circleScope(ALL_HANDS_TEAM_ID), circleScope(FRENS_TEAM_ID)],
          subject: BRUNO,
          timeZone: "UTC",
        });

        expect(upcoming.due.map(({ text }) => text)).toStrictEqual([TWIN_TEXT]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "shows a note left in a call to the person it is for and to nobody else in the circle",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* db.agentMemory.create({
          data: {
            id: "mem0timelinecallnote0001",
            organizationId: REINTERSECT_ORG_ID,
            scopeKind: "circle",
            scopeKey: `circle:${ALL_HANDS_TEAM_ID}`,
            teamId: ALL_HANDS_TEAM_ID,
            kind: "work_state",
            text: "Note for Fabia from Bruno: the pricing page needs the new tiers",
            salience: "useful",
            contentHash: "mem0timelinecallnote0001",
            aboutMemberId: FABIA_MEMBER_ID,
            tag: CALL_NOTE_TAG,
            dueAt: day("2026-09-16"),
            extractionVersion: "call-note-1",
          },
          select: { id: true },
        });
        yield* seedCircleTwin("mem0timelinecircleplain1", ALL_HANDS_TEAM_ID);

        const upcomingIn = (subject: MemorySubject) =>
          upcomingMemories({
            now: NOW,
            scopes: [circleScope(ALL_HANDS_TEAM_ID)],
            subject,
            timeZone: "UTC",
          });
        const fabia = yield* upcomingIn(FABIA);
        const bruno = yield* upcomingIn(BRUNO);

        expect(fabia.due.map(({ id }) => id)).toStrictEqual([
          "mem0timelinecallnote0001",
          "mem0timelinecircleplain1",
        ]);
        expect(bruno.due.map(({ id }) => id)).toStrictEqual(["mem0timelinecircleplain1"]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "shows a counterpart promise only to the member who organised the call it came from",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* db.teamMessageBoardPost.create({
          data: {
            id: "timeline-counterpart-post",
            authorId: BRUNO_MEMBER_ID,
            teamId: ALL_HANDS_TEAM_ID,
            title: { type: "doc", content: [] },
            content: { type: "doc", content: [] },
          },
        });
        yield* db.call.create({
          data: {
            id: "timeline-counterpart-call",
            organizationId: REINTERSECT_ORG_ID,
            teamId: ALL_HANDS_TEAM_ID,
            postId: "timeline-counterpart-post",
            createdById: BRUNO_MEMBER_ID,
            status: "ended",
            shareToken: "timeline-counterpart-share",
            roomName: "call_timeline-counterpart-call",
          },
        });
        yield* db.agentMemory.create({
          data: {
            id: "mem0timelinecounterpart1",
            organizationId: REINTERSECT_ORG_ID,
            scopeKind: "circle",
            scopeKey: `circle:${ALL_HANDS_TEAM_ID}`,
            teamId: ALL_HANDS_TEAM_ID,
            kind: "commitment",
            text: "Alex (Northwind) will send the SOC 2 Type II report",
            salience: "useful",
            contentHash: "mem0timelinecounterpart1",
            tag: COUNTERPART_PROMISE_TAG,
            dueAt: day("2026-09-16"),
            provenance: {
              create: {
                sourceKind: "call",
                sourceKey: "call:timeline-counterpart-call:v1:s4",
                callId: "timeline-counterpart-call",
                postId: "timeline-counterpart-post",
                callTranscriptVersion: 1,
                callSegmentSeq: 4,
                observedAt: day("2026-09-10"),
              },
            },
          },
          select: { id: true },
        });
        yield* seedCircleTwin("mem0timelinecounterpart2", ALL_HANDS_TEAM_ID);

        const upcomingIn = (subject: MemorySubject) =>
          upcomingMemories({
            now: NOW,
            scopes: [circleScope(ALL_HANDS_TEAM_ID)],
            subject,
            timeZone: "UTC",
          });
        const bruno = yield* upcomingIn(BRUNO);
        const fabia = yield* upcomingIn(FABIA);

        expect(bruno.due.map(({ id }) => id)).toStrictEqual([
          "mem0timelinecounterpart1",
          "mem0timelinecounterpart2",
        ]);
        expect(fabia.due.map(({ id }) => id)).toStrictEqual(["mem0timelinecounterpart2"]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});

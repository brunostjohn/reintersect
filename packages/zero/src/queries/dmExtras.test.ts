import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_TEAM_ID,
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_TEAM_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { Array, Duration, Effect, Order } from "effect";
import { AUSTIN_CTX, BRUNO_CTX, createAllDbsLayer, FABIA_CTX, runZQL } from "#__test__/index";
import { dmExtrasQueries } from "#queries/dmExtras";

type FollowUpStatus = "pending" | "fired" | "answered" | "cancelled";

const AT = Date.UTC(2026, 9, 11, 9);

const DAY = Duration.toMillis(Duration.days(1));

const [PAIR_A_ID, PAIR_B_ID] = Array.sort([BRUNO_MEMBER_ID, FABIA_MEMBER_ID], Order.string);

const ids = (rows: ReadonlyArray<{ readonly id: string }>) => Array.map(rows, ({ id }) => id);

const sortedIds = (rows: ReadonlyArray<{ readonly id: string }>) =>
  Array.sort(ids(rows), Order.string);

interface SeedPromiseOptions {
  readonly ownerMemberId: string;
  readonly counterpartIds?: ReadonlyArray<string>;
  readonly status?: "open" | "done" | "dropped";
  readonly teamId?: string;
  readonly dueAt?: number;
}

const seedPromise = Effect.fn("test.seedPromise")(function* ({
  ownerMemberId,
  counterpartIds = [],
  status = "open",
  teamId,
  dueAt,
}: SeedPromiseOptions) {
  const db = yield* PrismaService;

  const promise = yield* db.memberPromise.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      ownerMemberId,
      text: "Send the launch notes",
      source: teamId === undefined ? "dm" : "circleChat",
      sourceKey: createId(),
      status,
      teamId: teamId ?? null,
      dueAt: dueAt === undefined ? null : new Date(dueAt),
      confidence: 0.9,
      extractorVersion: "test",
      counterparts: { create: counterpartIds.map((memberId) => ({ memberId })) },
    },
  });

  return promise.id;
});

const seedPairPromises = Effect.gen(function* () {
  const brunoToFabia = yield* seedPromise({
    ownerMemberId: BRUNO_MEMBER_ID,
    counterpartIds: [FABIA_MEMBER_ID],
    dueAt: AT + DAY,
  });
  const fabiaToBruno = yield* seedPromise({
    ownerMemberId: FABIA_MEMBER_ID,
    counterpartIds: [BRUNO_MEMBER_ID],
    dueAt: AT + 2 * DAY,
  });
  const brunoDone = yield* seedPromise({
    ownerMemberId: BRUNO_MEMBER_ID,
    counterpartIds: [FABIA_MEMBER_ID],
    status: "done",
  });
  const brunoToAustin = yield* seedPromise({
    ownerMemberId: BRUNO_MEMBER_ID,
    counterpartIds: [AUSTIN_MEMBER_ID],
    dueAt: AT + 3 * DAY,
  });
  const austinToFabia = yield* seedPromise({
    ownerMemberId: AUSTIN_MEMBER_ID,
    counterpartIds: [FABIA_MEMBER_ID],
    dueAt: AT + 4 * DAY,
  });

  return { brunoToFabia, fabiaToBruno, brunoDone, brunoToAustin, austinToFabia };
});

const pairPromiseIds = (ctx: typeof BRUNO_CTX, personId: string) =>
  runZQL(dmExtrasQueries.pairPromises.fn({ args: { personId }, ctx })).pipe(Effect.map(sortedIds));

describe("[zero.queries] dmExtras pair state", () => {
  it.effect("returns the pair row to either person and nothing to a third", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const state = yield* db.dmPairState.create({
        data: {
          organizationId: REINTERSECT_ORG_ID,
          memberAId: PAIR_A_ID,
          memberBId: PAIR_B_ID,
          agreedStatement: "Standup moves to Thursdays",
          agreedAt: new Date(AT),
        },
      });
      const pairState = (ctx: typeof BRUNO_CTX, personId: string) =>
        runZQL(dmExtrasQueries.pairState.fn({ args: { personId }, ctx }));

      expect(yield* pairState(BRUNO_CTX, FABIA_MEMBER_ID)).toMatchObject({
        id: state.id,
        agreedStatement: "Standup moves to Thursdays",
      });
      expect((yield* pairState(FABIA_CTX, BRUNO_MEMBER_ID))?.id).toBe(state.id);
      expect(yield* pairState(AUSTIN_CTX, FABIA_MEMBER_ID)).toBeUndefined();
      expect(yield* pairState(AUSTIN_CTX, BRUNO_MEMBER_ID)).toBeUndefined();
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});

describe("[zero.queries] dmExtras promises", () => {
  it.effect("returns open promises in both directions of the pair only", () =>
    Effect.gen(function* () {
      const promises = yield* seedPairPromises;
      const pair = Array.sort([promises.brunoToFabia, promises.fabiaToBruno], Order.string);

      const forBruno = yield* runZQL(
        dmExtrasQueries.pairPromises.fn({ args: { personId: FABIA_MEMBER_ID }, ctx: BRUNO_CTX }),
      );

      expect(sortedIds(forBruno)).toEqual(pair);
      expect(forBruno.find(({ id }) => id === promises.brunoToFabia)).toMatchObject({
        owner: { id: BRUNO_MEMBER_ID },
        counterparts: [{ memberId: FABIA_MEMBER_ID, member: { id: FABIA_MEMBER_ID } }],
      });
      expect(yield* pairPromiseIds(FABIA_CTX, BRUNO_MEMBER_ID)).toEqual(pair);
      expect(yield* pairPromiseIds(AUSTIN_CTX, FABIA_MEMBER_ID)).toEqual([promises.austinToFabia]);
      expect(yield* pairPromiseIds(AUSTIN_CTX, BRUNO_MEMBER_ID)).toEqual([promises.brunoToAustin]);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("splits open promises into the ones you made and the ones made to you", () =>
    Effect.gen(function* () {
      const promises = yield* seedPairPromises;
      const mine = (ctx: typeof BRUNO_CTX) =>
        runZQL(dmExtrasQueries.myPromises.fn({ args: {}, ctx })).pipe(Effect.map(ids));
      const toMe = (ctx: typeof BRUNO_CTX) =>
        runZQL(dmExtrasQueries.promisesToMe.fn({ args: {}, ctx })).pipe(Effect.map(ids));

      expect(yield* mine(BRUNO_CTX)).toEqual([promises.brunoToFabia, promises.brunoToAustin]);
      expect(yield* toMe(BRUNO_CTX)).toEqual([promises.fabiaToBruno]);
      expect(yield* mine(FABIA_CTX)).toEqual([promises.fabiaToBruno]);
      expect(yield* toMe(FABIA_CTX)).toEqual([promises.brunoToFabia, promises.austinToFabia]);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("returns a circle's dated open promises to its members only", () =>
    Effect.gen(function* () {
      const brunoCircleDated = yield* seedPromise({
        ownerMemberId: BRUNO_MEMBER_ID,
        teamId: BRUNO_TEAM_ID,
        dueAt: AT + DAY,
      });
      const allHandsDated = yield* seedPromise({
        ownerMemberId: BRUNO_MEMBER_ID,
        teamId: ALL_HANDS_TEAM_ID,
        dueAt: AT + 2 * DAY,
      });

      yield* seedPromise({ ownerMemberId: BRUNO_MEMBER_ID, teamId: BRUNO_TEAM_ID });
      yield* seedPromise({
        ownerMemberId: BRUNO_MEMBER_ID,
        teamId: BRUNO_TEAM_ID,
        dueAt: AT + 3 * DAY,
        status: "done",
      });

      const circle = (ctx: typeof BRUNO_CTX, teamId: string) =>
        runZQL(dmExtrasQueries.circlePromises.fn({ args: { teamId }, ctx })).pipe(Effect.map(ids));

      expect(yield* circle(BRUNO_CTX, BRUNO_TEAM_ID)).toEqual([brunoCircleDated]);
      expect(yield* circle(FABIA_CTX, BRUNO_TEAM_ID)).toEqual([]);
      expect(yield* circle(AUSTIN_CTX, BRUNO_TEAM_ID)).toEqual([]);
      expect(yield* circle(FABIA_CTX, ALL_HANDS_TEAM_ID)).toEqual([allHandsDated]);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});

describe("[zero.queries] dmExtras promise", () => {
  const one = (ctx: typeof BRUNO_CTX, id: string) =>
    runZQL(dmExtrasQueries.promise.fn({ args: { id }, ctx }));

  it.effect("returns one promise to its owner and the people it is to, open or closed", () =>
    Effect.gen(function* () {
      const promises = yield* seedPairPromises;

      expect(yield* one(BRUNO_CTX, promises.brunoToFabia)).toMatchObject({
        id: promises.brunoToFabia,
        text: "Send the launch notes",
        dueAt: AT + DAY,
        status: "open",
        source: "dm",
        owner: { id: BRUNO_MEMBER_ID },
        counterparts: [{ memberId: FABIA_MEMBER_ID, member: { id: FABIA_MEMBER_ID } }],
      });
      expect((yield* one(FABIA_CTX, promises.brunoToFabia))?.id).toBe(promises.brunoToFabia);
      expect(yield* one(AUSTIN_CTX, promises.brunoToFabia)).toBeUndefined();
      expect((yield* one(BRUNO_CTX, promises.brunoDone))?.status).toBe("done");
      expect(yield* one(BRUNO_CTX, promises.austinToFabia)).toBeUndefined();
      expect(yield* one(BRUNO_CTX, "promise-gone")).toBeUndefined();
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("carries the circle only for someone who can read that circle", () =>
    Effect.gen(function* () {
      const inBrunoCircle = yield* seedPromise({
        ownerMemberId: BRUNO_MEMBER_ID,
        counterpartIds: [FABIA_MEMBER_ID],
        teamId: BRUNO_TEAM_ID,
        dueAt: AT + DAY,
      });

      expect(yield* one(BRUNO_CTX, inBrunoCircle)).toMatchObject({
        teamId: BRUNO_TEAM_ID,
        team: { id: BRUNO_TEAM_ID },
      });

      const forFabia = yield* one(FABIA_CTX, inBrunoCircle);

      expect(forFabia?.id).toBe(inBrunoCircle);
      expect(forFabia?.team ?? null).toBeNull();
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});

describe("[zero.queries] dmExtras promises Reintersect closed", () => {
  const closeAs = (id: string, at: number, byId: string) =>
    Effect.flatMap(PrismaService, (db) =>
      db.memberPromise.update({
        where: { id },
        data: { status: "done", statusChangedAt: new Date(at), statusChangedById: byId },
      }),
    );

  it.effect("returns the pair's promises Reintersect closed since a time, newest first", () =>
    Effect.gen(function* () {
      const promises = yield* seedPairPromises;
      const earlier = yield* seedPromise({
        ownerMemberId: BRUNO_MEMBER_ID,
        counterpartIds: [FABIA_MEMBER_ID],
      });

      yield* closeAs(promises.brunoToFabia, AT + DAY, "reintersect");
      yield* closeAs(promises.fabiaToBruno, AT + 2 * DAY, "reintersect");
      yield* closeAs(promises.brunoToAustin, AT + DAY, "reintersect");
      yield* closeAs(promises.brunoDone, AT + DAY, BRUNO_MEMBER_ID);
      yield* closeAs(earlier, AT - DAY, "reintersect");

      const closed = (ctx: typeof BRUNO_CTX, personId: string) =>
        runZQL(
          dmExtrasQueries.pairPromisesClosedByReintersect.fn({
            args: { personId, sinceMs: AT },
            ctx,
          }),
        );
      const forBruno = yield* closed(BRUNO_CTX, FABIA_MEMBER_ID);

      expect(ids(forBruno)).toEqual([promises.fabiaToBruno, promises.brunoToFabia]);
      expect(forBruno[0]).toMatchObject({
        status: "done",
        statusChangedById: "reintersect",
        statusChangedAt: AT + 2 * DAY,
        owner: { id: FABIA_MEMBER_ID },
        counterparts: [{ memberId: BRUNO_MEMBER_ID }],
      });
      expect(ids(yield* closed(FABIA_CTX, BRUNO_MEMBER_ID))).toEqual([
        promises.fabiaToBruno,
        promises.brunoToFabia,
      ]);
      expect(ids(yield* closed(AUSTIN_CTX, FABIA_MEMBER_ID))).toEqual([]);
      expect(ids(yield* closed(AUSTIN_CTX, BRUNO_MEMBER_ID))).toEqual([promises.brunoToAustin]);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("returns a circle's promises Reintersect closed to its members only", () =>
    Effect.gen(function* () {
      const inBrunoCircle = yield* seedPromise({
        ownerMemberId: BRUNO_MEMBER_ID,
        teamId: BRUNO_TEAM_ID,
      });
      const inAllHands = yield* seedPromise({
        ownerMemberId: BRUNO_MEMBER_ID,
        teamId: ALL_HANDS_TEAM_ID,
        dueAt: AT + DAY,
      });
      const byPerson = yield* seedPromise({
        ownerMemberId: BRUNO_MEMBER_ID,
        teamId: ALL_HANDS_TEAM_ID,
      });

      yield* closeAs(inBrunoCircle, AT + DAY, "reintersect");
      yield* closeAs(inAllHands, AT + DAY, "reintersect");
      yield* closeAs(byPerson, AT + DAY, BRUNO_MEMBER_ID);

      const closed = (ctx: typeof BRUNO_CTX, teamId: string, sinceMs = AT) =>
        runZQL(
          dmExtrasQueries.circlePromisesClosedByReintersect.fn({ args: { teamId, sinceMs }, ctx }),
        ).pipe(Effect.map(ids));

      expect(yield* closed(BRUNO_CTX, BRUNO_TEAM_ID)).toEqual([inBrunoCircle]);
      expect(yield* closed(FABIA_CTX, BRUNO_TEAM_ID)).toEqual([]);
      expect(yield* closed(FABIA_CTX, ALL_HANDS_TEAM_ID)).toEqual([inAllHands]);
      expect(yield* closed(FABIA_CTX, ALL_HANDS_TEAM_ID, AT + 2 * DAY)).toEqual([]);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});

describe("[zero.queries] dmExtras move requests", () => {
  it.effect("shows a move request to the requester and the partner only", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const request = yield* db.dmMoveRequest.create({
        data: {
          organizationId: REINTERSECT_ORG_ID,
          requesterMemberId: BRUNO_MEMBER_ID,
          partnerMemberId: FABIA_MEMBER_ID,
          teamId: ALL_HANDS_TEAM_ID,
          messageIds: [],
          title: "Standup plan",
          preview: [],
        },
      });
      const requests = (ctx: typeof BRUNO_CTX, personId: string) =>
        runZQL(dmExtrasQueries.moveRequests.fn({ args: { personId }, ctx }));
      const single = (ctx: typeof BRUNO_CTX) =>
        runZQL(dmExtrasQueries.moveRequest.fn({ args: { id: request.id }, ctx }));

      expect(yield* requests(BRUNO_CTX, FABIA_MEMBER_ID)).toMatchObject([
        {
          id: request.id,
          team: { id: ALL_HANDS_TEAM_ID },
          requester: { id: BRUNO_MEMBER_ID },
        },
      ]);
      expect(ids(yield* requests(FABIA_CTX, BRUNO_MEMBER_ID))).toEqual([request.id]);
      expect(yield* requests(AUSTIN_CTX, FABIA_MEMBER_ID)).toEqual([]);
      expect(yield* requests(AUSTIN_CTX, BRUNO_MEMBER_ID)).toEqual([]);
      expect((yield* single(FABIA_CTX))?.id).toBe(request.id);
      expect(yield* single(AUSTIN_CTX)).toBeUndefined();
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});

describe("[zero.queries] dmExtras follow-ups", () => {
  it.effect("lists your pending and fired follow-ups by due time", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const brunoFollowUp = (status: FollowUpStatus, dueOffset: number) => ({
        id: createId(),
        organizationId: REINTERSECT_ORG_ID,
        memberId: BRUNO_MEMBER_ID,
        kind: "remindMe" as const,
        partnerMemberId: FABIA_MEMBER_ID,
        dueAt: new Date(AT + dueOffset),
        status,
      });
      const pending = brunoFollowUp("pending", 2 * DAY);
      const fired = brunoFollowUp("fired", DAY);
      const fabias = {
        ...brunoFollowUp("pending", DAY),
        memberId: FABIA_MEMBER_ID,
        partnerMemberId: BRUNO_MEMBER_ID,
      };
      const followUps = (ctx: typeof BRUNO_CTX) =>
        runZQL(dmExtrasQueries.myFollowUps.fn({ args: {}, ctx })).pipe(Effect.map(ids));

      yield* db.followUp.createMany({
        data: [
          pending,
          fired,
          fabias,
          brunoFollowUp("answered", 3 * DAY),
          brunoFollowUp("cancelled", 4 * DAY),
        ],
      });

      expect(yield* followUps(BRUNO_CTX)).toEqual([fired.id, pending.id]);
      expect(yield* followUps(FABIA_CTX)).toEqual([fabias.id]);
      expect(yield* followUps(AUSTIN_CTX)).toEqual([]);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});

describe("[zero.queries] dmExtras pair memories", () => {
  it.effect("returns the pair's current memories to the two people only", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const memory = (text: string) => ({
        id: createId(),
        organizationId: REINTERSECT_ORG_ID,
        scopeKind: "pair" as const,
        scopeKey: `pair:${PAIR_A_ID}:${PAIR_B_ID}`,
        pairMemberAId: PAIR_A_ID,
        pairMemberBId: PAIR_B_ID,
        kind: "knowledge" as const,
        text,
        contentHash: createId(),
      });
      const current = memory("Standup moves to Thursdays");
      const memories = (ctx: typeof BRUNO_CTX, personId: string) =>
        runZQL(dmExtrasQueries.pairMemories.fn({ args: { personId }, ctx })).pipe(Effect.map(ids));

      yield* db.agentMemory.createMany({
        data: [
          current,
          { ...memory("Standup was on Mondays"), supersededAt: new Date(AT) },
          { ...memory("Fabia prefers calls"), forgottenAt: new Date(AT) },
        ],
      });

      expect(yield* memories(BRUNO_CTX, FABIA_MEMBER_ID)).toEqual([current.id]);
      expect(yield* memories(FABIA_CTX, BRUNO_MEMBER_ID)).toEqual([current.id]);
      expect(yield* memories(AUSTIN_CTX, FABIA_MEMBER_ID)).toEqual([]);
      expect(yield* memories(AUSTIN_CTX, BRUNO_MEMBER_ID)).toEqual([]);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});

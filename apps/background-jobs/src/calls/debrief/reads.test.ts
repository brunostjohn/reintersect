import type { CallSummary } from "@reintersect/calls";
import type { DebriefContext } from "./types";
import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_TEAM_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  SANDBOX_ORG_ID,
} from "@reintersect/database";
import { MeilisearchTestLayer } from "@reintersect/effect/test";
import { createAllDbsLayer, FRENS_TEAM_ID } from "@reintersect/zero/test";
import { Array, Effect, Layer, Option, TestClock } from "effect";
import { loadCallDebriefContext } from "./reads";
import {
  DEBRIEF_CALL_ID,
  debriefCallRow,
  EARLIER_AT,
  EARLIER_CALL_ID,
  seedDebriefCall,
  seedMemory,
  vendorSummary,
} from "./testFixtures";

const NOW = Date.parse("2026-09-29T16:00:00.000Z");

const TEST_LAYER = Layer.mergeAll(createAllDbsLayer({ seed: true }), MeilisearchTestLayer);

const loadContext = (summary: CallSummary) =>
  Effect.gen(function* () {
    yield* TestClock.setTime(NOW);

    const call = yield* debriefCallRow;

    return yield* loadCallDebriefContext({ call, summary });
  });

const groupsById = (context: DebriefContext) =>
  Array.map(context.memories, ({ id, group }) => ({ id, group }));

const idsOf = (context: DebriefContext) => Array.map(context.memories, ({ id }) => id);

const internalSummary = vendorSummary({
  headline: "Weekly search sync",
  purposes: ["sync"],
  counterpart: null,
  nextSteps: [],
  topics: [
    {
      title: "Search rewrite",
      purpose: "sync",
      items: [
        {
          _tag: "update",
          text: "The staging keys arrived, so the Search rewrite is unblocked.",
          owner: "m1",
          status: "done",
          cites: ["s2"],
        },
      ],
    },
  ],
});

describe("loadCallDebriefContext", () => {
  it.effect(
    "reads what the circle knew about the counterpart before this call",
    () =>
      Effect.gen(function* () {
        yield* seedDebriefCall({ summary: vendorSummary() });
        yield* seedMemory({
          id: "pricenew",
          kind: "knowledge",
          tag: "counterpart_fact",
          text: "Northwind quoted $18 per seat per month.",
          organisations: ["Northwind"],
          source: "this",
        });
        yield* seedMemory({
          id: "priceold",
          kind: "knowledge",
          tag: "counterpart_fact",
          text: "Northwind quoted $15 per seat per month.",
          organisations: ["Northwind"],
          supersededById: "pricenew",
        });
        yield* seedMemory({
          id: "soc2open",
          kind: "commitment",
          tag: "counterpart_promise",
          text: "Alex sends the SOC 2 report.",
          organisations: ["Northwind"],
          others: ["Alex Kim"],
          dueAt: new Date("2026-09-20T00:00:00.000Z"),
        });
        yield* seedMemory({
          id: "soc2kept",
          kind: "commitment",
          tag: "counterpart_promise",
          text: "Alex sends the security questionnaire.",
          organisations: ["Northwind"],
          keptAt: new Date("2026-09-10T00:00:00.000Z"),
        });
        yield* seedMemory({
          id: "ssoours",
          kind: "commitment",
          text: "Bruno: Send Northwind the SSO timeline.",
          organisations: ["Northwind"],
        });
        yield* seedMemory({
          id: "pilotours",
          kind: "commitment",
          text: "Bruno: Book the pilot kickoff.",
        });
        yield* seedMemory({
          id: "forgotten",
          kind: "commitment",
          tag: "counterpart_promise",
          text: "Alex sends the pricing sheet.",
          organisations: ["Northwind"],
          forgottenAt: new Date("2026-09-12T00:00:00.000Z"),
        });
        yield* seedMemory({
          id: "othercircle",
          kind: "commitment",
          tag: "counterpart_promise",
          text: "Northwind sends the DPA.",
          organisations: ["Northwind"],
          teamId: FRENS_TEAM_ID,
        });

        const context = yield* loadContext(vendorSummary());

        expect(groupsById(context)).toEqual(
          expect.arrayContaining([
            { id: "priceold", group: "fact" },
            { id: "soc2open", group: "promise" },
            { id: "ssoours", group: "commitment" },
            { id: "pilotours", group: "commitment" },
          ]),
        );
        Array.forEach(["pricenew", "soc2kept", "forgotten", "othercircle"], (hidden) =>
          expect(idsOf(context)).not.toContain(hidden),
        );
        expect(Array.findFirst(context.memories, ({ id }) => id === "priceold")).toStrictEqual(
          Option.some({
            id: "priceold",
            group: "fact",
            text: "Northwind quoted $15 per seat per month.",
            dueAt: null,
            source: { callId: EARLIER_CALL_ID, label: expect.any(String), observedAt: EARLIER_AT },
            replacedBy: { text: "Northwind quoted $18 per seat per month.", onThisCall: true },
            company: "Northwind",
          }),
        );
        expect(context.counterparts).toStrictEqual([{ name: "Northwind", contacts: ["Alex Kim"] }]);
        expect(context.participants).toStrictEqual([
          { handle: "m1", name: expect.any(String), kind: "member" },
          { handle: "g1", name: "Alex Kim", kind: "guest" },
        ]);
        expect(context.segments[1]).toMatchObject({ seq: 2, speaker: "Alex Kim" });
        expect(context.conversation.body).toContain("Budget is fixed for this quarter.");
        expect(context.consistencyEnabled).toBe(false);
      }).pipe(Effect.provide(TEST_LAYER)),
    { timeout: 60_000 },
  );

  it.effect(
    "finds the counterpart from the summary when the registry has not caught up",
    () =>
      Effect.gen(function* () {
        yield* seedDebriefCall({ summary: vendorSummary(), registry: false });
        yield* seedMemory({
          id: "soc2open",
          kind: "commitment",
          tag: "counterpart_promise",
          text: "Alex sends the SOC 2 report.",
          organisations: ["Northwind"],
        });

        const context = yield* loadContext(vendorSummary());

        expect(groupsById(context)).toContainEqual({ id: "soc2open", group: "promise" });
        expect(context.counterparts).toStrictEqual([{ name: "Northwind", contacts: ["Alex Kim"] }]);
      }).pipe(Effect.provide(TEST_LAYER)),
    { timeout: 60_000 },
  );

  it.effect(
    "carries continuity for an internal call through the entities it shares with earlier memory",
    () =>
      Effect.gen(function* () {
        yield* seedDebriefCall({ summary: internalSummary, guest: false });
        yield* seedMemory({
          id: "rewritenow",
          kind: "decision",
          text: "Ship the search rewrite on Thursday.",
          others: ["Search rewrite"],
          source: "this",
        });
        yield* seedMemory({
          id: "blocker",
          kind: "work_state",
          text: "The search rewrite is blocked on staging keys from the vendor.",
          others: ["Search rewrite"],
        });
        yield* seedMemory({
          id: "billing",
          kind: "decision",
          text: "Move billing to annual plans.",
          others: ["Billing"],
        });

        const context = yield* loadContext(internalSummary);

        expect(groupsById(context)).toStrictEqual([{ id: "blocker", group: "continuity" }]);
        expect(context.counterparts).toStrictEqual([]);
      }).pipe(Effect.provide(TEST_LAYER)),
    { timeout: 60_000 },
  );

  it.effect(
    "offers what we told other companies only when the workspace turned the checks on",
    () =>
      Effect.gen(function* () {
        yield* seedDebriefCall({ summary: vendorSummary(), consistencyChecks: true });
        yield* seedMemory({
          id: "toldaccel",
          kind: "knowledge",
          tag: "told_counterpart",
          text: "We told Accel monthly churn is 3%.",
          organisations: ["Accel"],
        });
        yield* seedMemory({
          id: "toldnorthwind",
          kind: "knowledge",
          tag: "told_counterpart",
          text: "We told Northwind monthly churn is 2%.",
          organisations: ["Northwind"],
        });
        yield* seedMemory({
          id: "toldindex",
          kind: "knowledge",
          tag: "told_counterpart",
          text: "We told Index the team is twelve people.",
          organisations: ["Index"],
        });

        const context = yield* loadContext(vendorSummary());

        expect(context.consistencyEnabled).toBe(true);
        expect(
          Array.filter(groupsById(context), ({ group }) => group === "consistency"),
        ).toStrictEqual([{ id: "toldaccel", group: "consistency" }]);
      }).pipe(Effect.provide(TEST_LAYER)),
    { timeout: 60_000 },
  );

  it.effect(
    "reads no consistency candidates while the checks are off",
    () =>
      Effect.gen(function* () {
        yield* seedDebriefCall({ summary: vendorSummary(), consistencyChecks: false });
        yield* seedMemory({
          id: "toldaccel",
          kind: "knowledge",
          tag: "told_counterpart",
          text: "We told Accel monthly churn is 3%.",
          organisations: ["Accel"],
        });

        const context = yield* loadContext(vendorSummary());

        expect(context.consistencyEnabled).toBe(false);
        expect(idsOf(context)).not.toContain("toldaccel");
      }).pipe(Effect.provide(TEST_LAYER)),
    { timeout: 60_000 },
  );

  it.effect(
    "reads a connected workspace's person's open promises and names them with their workspace",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedDebriefCall({ summary: internalSummary, guest: false });

        const connection = yield* db.teamConnection.create({ data: { status: "active" } });
        const peer = yield* db.teamConnectionPeer.create({
          data: {
            connectionId: connection.id,
            kind: "reintersect",
            role: "peer",
            status: "active",
            displayName: "Rocicorp",
          },
        });
        const actor = yield* db.actor.create({
          data: {
            kind: "external",
            sourcePeerId: peer.id,
            externalUserId: "rocicorp-member-dana",
            displayName: "Dana Lee",
            externalWorkspaceName: "Rocicorp",
          },
        });

        yield* db.callParticipant.create({
          data: {
            id: `${DEBRIEF_CALL_ID}-dana`,
            callId: DEBRIEF_CALL_ID,
            kind: "external",
            identity: `external:${actor.id}`,
            actorId: actor.id,
            guestName: "Dana Lee",
            firstJoinedAt: new Date("2026-09-29T14:01:00.000Z"),
          },
        });
        yield* seedMemory({
          id: "danadeck",
          kind: "commitment",
          tag: "counterpart_promise",
          text: "Dana sends the pilot deck.",
          others: ["Dana Lee"],
        });
        yield* seedMemory({
          id: "danaelsewhere",
          kind: "commitment",
          tag: "counterpart_promise",
          text: "Dana sends the security review.",
          others: ["Dana Lee"],
          teamId: FRENS_TEAM_ID,
        });

        const context = yield* loadContext(internalSummary);

        expect(groupsById(context)).toContainEqual({ id: "danadeck", group: "promise" });
        expect(idsOf(context)).not.toContain("danaelsewhere");
        expect(context.participants).toStrictEqual([
          { handle: "m1", name: expect.any(String), kind: "member" },
          { handle: "g1", name: "Dana Lee (Rocicorp)", kind: "guest" },
        ]);
      }).pipe(Effect.provide(TEST_LAYER)),
    { timeout: 60_000 },
  );

  it.effect(
    "finds a connected workspace's person's company by their own email",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedDebriefCall({ summary: internalSummary, guest: false });

        yield* db.callCounterpart.create({
          data: {
            organizationId: REINTERSECT_ORG_ID,
            teamId: ALL_HANDS_TEAM_ID,
            name: "Northwind",
            normalizedName: "northwind",
            domain: "northwind.example",
            firstCallAt: EARLIER_AT,
            lastCallAt: EARLIER_AT,
            contacts: {
              create: {
                organizationId: REINTERSECT_ORG_ID,
                teamId: ALL_HANDS_TEAM_ID,
                email: "alex@northwind.example",
                name: "Alex Kim",
                lastCallAt: EARLIER_AT,
              },
            },
          },
        });
        yield* db.user.create({
          data: {
            id: "debriefalexuser",
            name: "Alex Kim",
            email: "Alex@Northwind.example",
            emailVerified: true,
          },
        });
        yield* db.member.create({
          data: {
            id: "debriefalexmember",
            organizationId: SANDBOX_ORG_ID,
            userId: "debriefalexuser",
            role: "member",
          },
        });

        const connection = yield* db.teamConnection.create({ data: { status: "active" } });
        const peer = yield* db.teamConnectionPeer.create({
          data: {
            connectionId: connection.id,
            kind: "reintersect",
            role: "peer",
            status: "active",
            displayName: "Northwind",
          },
        });
        const actor = yield* db.actor.create({
          data: {
            kind: "external",
            sourcePeerId: peer.id,
            externalUserId: "debriefalexmember",
            displayName: "Alex Kim",
            externalWorkspaceName: "Northwind",
          },
        });

        yield* db.callParticipant.create({
          data: {
            id: `${DEBRIEF_CALL_ID}-alex-external`,
            callId: DEBRIEF_CALL_ID,
            kind: "external",
            identity: `external:${actor.id}`,
            actorId: actor.id,
            guestName: "Alex Kim",
            firstJoinedAt: new Date("2026-09-29T14:01:00.000Z"),
          },
        });
        yield* seedMemory({
          id: "northwindseats",
          kind: "knowledge",
          tag: "counterpart_fact",
          text: "Northwind quoted $15 per seat per month.",
          organisations: ["Northwind"],
        });

        const context = yield* loadContext(internalSummary);

        expect(context.counterparts).toStrictEqual([{ name: "Northwind", contacts: ["Alex Kim"] }]);
        expect(groupsById(context)).toContainEqual({ id: "northwindseats", group: "fact" });
      }).pipe(Effect.provide(TEST_LAYER)),
    { timeout: 60_000 },
  );
});

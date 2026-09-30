import { describe, expect, it } from "@effect/vitest";
import { COUNTERPART_PROMISE_TAG } from "@reintersect/agent-memory";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  createAllDbsLayer,
  FRENS_TEAM_ID,
  REINTERSECT_ORG_ID,
} from "@reintersect/zero/test";
import { Array, Effect, TestClock } from "effect";
import {
  DEBRIEF_CALL_ID,
  EARLIER_CALL_ID,
  seedDebriefCall,
  seedMemory,
  vendorSummary,
} from "#calls/debrief/testFixtures";
import { loadCircleRelationships } from "./snapshot";

const NOW = Date.parse("2026-09-29T16:00:00.000Z");

const TEST_LAYER = createAllDbsLayer({ seed: true });

const seedNorthwind = Effect.gen(function* () {
  yield* TestClock.setTime(NOW);
  yield* seedDebriefCall({ summary: vendorSummary() });
  yield* seedMemory({
    id: "soc2late",
    kind: "commitment",
    tag: COUNTERPART_PROMISE_TAG,
    text: "Alex (Northwind) will send the SOC 2 report",
    organisations: ["Northwind"],
    dueAt: new Date("2026-09-20T00:00:00.000Z"),
  });
  yield* seedMemory({
    id: "dpaopen",
    kind: "commitment",
    tag: COUNTERPART_PROMISE_TAG,
    text: "Northwind will send the DPA",
    organisations: ["Northwind"],
    dueAt: new Date("2026-10-06T00:00:00.000Z"),
  });
  yield* seedMemory({
    id: "questionnairekept",
    kind: "commitment",
    tag: COUNTERPART_PROMISE_TAG,
    text: "Alex (Northwind) will send the security questionnaire",
    organisations: ["Northwind"],
    keptAt: new Date("2026-09-10T00:00:00.000Z"),
  });
  yield* seedMemory({
    id: "pilotours",
    kind: "commitment",
    text: "Bruno: Send Northwind the pilot scope",
    organisations: ["Northwind"],
  });
  yield* seedMemory({
    id: "notefornadia",
    kind: "commitment",
    tag: "call_note",
    text: "Nadia: Follow up with Northwind on pricing",
    organisations: ["Northwind"],
  });
  yield* seedMemory({
    id: "othercircle",
    kind: "commitment",
    tag: COUNTERPART_PROMISE_TAG,
    text: "Northwind will send the invoice",
    organisations: ["Northwind"],
    teamId: FRENS_TEAM_ID,
  });
});

const northwindFor = (emails: ReadonlyArray<string>, excludeCallId: string | null = null) =>
  loadCircleRelationships({
    organizationId: REINTERSECT_ORG_ID,
    teamId: ALL_HANDS_TEAM_ID,
    emails,
    excludeCallId,
  });

describe("loadCircleRelationships", () => {
  it.effect(
    "sums up what the circle knows about a guest's company",
    () =>
      Effect.gen(function* () {
        yield* seedNorthwind;

        const [northwind, ...rest] = yield* northwindFor([" Alex@Northwind.example "]);

        expect(rest).toStrictEqual([]);
        expect(northwind).toMatchObject({
          key: "northwind",
          name: "Northwind",
          callCount: 1,
          lastCall: { callId: DEBRIEF_CALL_ID, title: "Northwind pricing" },
          theirPromises: [
            {
              memoryId: "soc2late",
              text: "Alex will send the SOC 2 report",
              due: "2026-09-20",
              overdue: true,
            },
            { memoryId: "dpaopen", text: "Northwind will send the DPA", due: "2026-10-06" },
          ],
          ourPromises: [{ memoryId: "pilotours", overdue: false, due: null }],
        });
        expect(northwind?.lastCall?.permalink).toContain(
          `/call/${DEBRIEF_CALL_ID}/summary?source=citation`,
        );
        expect(northwind?.contacts).toStrictEqual([
          {
            email: "alex@northwind.example",
            name: "Alex Kim",
            lastCall: expect.objectContaining({ callId: DEBRIEF_CALL_ID }),
            members: [{ memberId: BRUNO_MEMBER_ID, name: expect.any(String), callCount: 1 }],
          },
        ]);
      }).pipe(Effect.provide(TEST_LAYER)),
    { timeout: 60_000 },
  );

  it.effect(
    "leaves the call being looked at out of its history",
    () =>
      Effect.gen(function* () {
        yield* seedNorthwind;

        const [northwind] = yield* northwindFor(["alex@northwind.example"], DEBRIEF_CALL_ID);

        expect(northwind?.callCount).toBe(0);
        expect(northwind?.lastCall).toBeNull();
        expect(northwind?.contacts[0]?.lastCall?.callId).toBe(EARLIER_CALL_ID);
        expect(northwind?.contacts[0]?.members).toStrictEqual([]);
      }).pipe(Effect.provide(TEST_LAYER)),
    { timeout: 60_000 },
  );

  it.effect(
    "knows nothing about an address the circle has never met",
    () =>
      Effect.gen(function* () {
        yield* seedNorthwind;

        const relationships = yield* northwindFor(["someone@elsewhere.example", "not-an-email"]);
        const none = yield* northwindFor([]);

        expect(relationships).toStrictEqual([]);
        expect(none).toStrictEqual([]);
      }).pipe(Effect.provide(TEST_LAYER)),
    { timeout: 60_000 },
  );

  it.effect(
    "keeps kept promises, call notes and other circles out",
    () =>
      Effect.gen(function* () {
        yield* seedNorthwind;

        const [northwind] = yield* northwindFor(["alex@northwind.example"]);
        const shown = Array.map(
          [...(northwind?.theirPromises ?? []), ...(northwind?.ourPromises ?? [])],
          ({ memoryId }) => memoryId,
        );

        Array.forEach(["questionnairekept", "notefornadia", "othercircle"], (hidden) =>
          expect(shown).not.toContain(hidden),
        );
      }).pipe(Effect.provide(TEST_LAYER)),
    { timeout: 60_000 },
  );
});

import type { UnitMembership } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_TEAM_ID,
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { circleStoryGate } from "@reintersect/effect/schema";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Duration, Effect, Option, Order, TestClock } from "effect";
import { seedConversation } from "#circleChat/proactive/testFixtures";
import { linkToImport } from "#stories/provenanceTestFixtures";
import { callUnitKey, conversationUnitKey } from "#stories/units/types";
import {
  ASSIGN_AT,
  ASSIGN_LATER,
  ASSIGN_TEST_TIMEOUT,
  basisVector,
  publishDecision,
  seedStory,
  seedUnits,
  sourceRow,
} from "./testFixtures.ts";
import { loadCascadeUnits } from "./units.ts";

const AFTER_LATER = new Date("2026-10-06T09:00:00.000Z");

const MONTH_ON = new Date(ASSIGN_LATER.getTime() + Duration.toMillis(Duration.days(30)));

const AN_HOUR_AGO = new Date(MONTH_ON.getTime() - Duration.toMillis(Duration.hours(1)));

const byStoryId = Order.mapInput(Order.string, (membership: UnitMembership) => membership.storyId);

describe("loadCascadeUnits", () => {
  it.effect(
    "loads the room's units with their active stories and what happened since the last write",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const [decided, moved, quietCard, waiting, elsewhere, callPost] = yield* Effect.all(
          Array.makeBy(6, () => seedConversation(ALL_HANDS_TEAM_ID)),
        );
        const callId = createId();

        yield* db.call.create({
          data: {
            id: callId,
            organizationId: REINTERSECT_ORG_ID,
            teamId: ALL_HANDS_TEAM_ID,
            postId: callPost,
            createdById: BRUNO_MEMBER_ID,
            status: "ended",
            shareToken: `${callId}-share`,
            roomName: `call_${callId}`,
            summaryAt: ASSIGN_LATER,
          },
        });
        yield* publishDecision({
          postId: decided,
          title: "Ship the pricing page on Friday",
          createdAt: ASSIGN_LATER,
        });
        yield* db.conversationCard.update({
          where: { id: decided },
          data: { phase: "doing", phaseSource: "person", phaseChangedAt: ASSIGN_LATER },
        });
        yield* db.conversationCard.update({
          where: { id: moved },
          data: { phase: "done", phaseChangedAt: ASSIGN_LATER },
        });
        yield* db.conversationCard.update({
          where: { id: waiting },
          data: { phase: "waiting", phaseChangedAt: ASSIGN_LATER },
        });
        yield* seedStory("launch");
        yield* seedStory("billing");
        yield* seedStory("old", { archivedAt: ASSIGN_AT });
        yield* db.storyThemeProfile.create({
          data: { storyId: "launch", centroid: [1, 0, 0], unitCount: 2 },
        });
        yield* seedUnits([
          {
            sourceKey: conversationUnitKey(decided),
            sourceId: decided,
            embedding: basisVector(0),
          },
          {
            sourceKey: conversationUnitKey(moved),
            sourceId: moved,
            embedding: basisVector(0),
            embeddingModel: "voyageai/voyage-4-lite",
          },
          { sourceKey: conversationUnitKey(quietCard), sourceId: quietCard },
          { sourceKey: conversationUnitKey(waiting), sourceId: waiting, eligible: false },
          {
            sourceKey: conversationUnitKey(elsewhere),
            sourceId: elsewhere,
            roomKey: circleStoryGate(ALL_HANDS_TEAM_ID),
          },
          { sourceKey: callUnitKey(callId), sourceId: callId, kind: "call" },
        ]);
        yield* db.storySource.createMany({
          data: [
            sourceRow({
              storyId: "launch",
              sourceKey: conversationUnitKey(decided),
              state: "active",
            }),
            sourceRow({ storyId: "old", sourceKey: conversationUnitKey(decided), state: "active" }),
            sourceRow({
              storyId: "billing",
              sourceKey: conversationUnitKey(decided),
              state: "removed",
            }),
            sourceRow({
              storyId: "launch",
              sourceKey: conversationUnitKey(moved),
              state: "active",
              updatedAt: AFTER_LATER,
            }),
          ],
        });

        const units = yield* loadCascadeUnits({
          organizationId: REINTERSECT_ORG_ID,
          roomKey: "workspace",
          unitKeys: [
            conversationUnitKey(decided),
            conversationUnitKey(moved),
            conversationUnitKey(quietCard),
            conversationUnitKey(waiting),
            conversationUnitKey(elsewhere),
            callUnitKey(callId),
            conversationUnitKey(decided),
          ],
        });
        const unitFor = (unitKey: string) =>
          Array.findFirst(units, (unit) => unit.unitKey === unitKey).pipe(Option.getOrThrow);

        expect(units).toHaveLength(5);
        expect(unitFor(conversationUnitKey(decided))).toMatchObject({
          kind: "conversation",
          sourceId: decided,
          gate: Option.none(),
          eligible: true,
          embedding: Option.some(basisVector(0)),
          triggers: ["decision", "phase", "correction"],
        });
        expect(
          Array.sort(unitFor(conversationUnitKey(decided)).memberships, byStoryId),
        ).toStrictEqual([
          { storyId: "launch", standing: "live", centroid: Option.some([1, 0, 0]) },
          { storyId: "old", standing: "archived", centroid: Option.none() },
        ]);
        expect(unitFor(conversationUnitKey(moved))).toMatchObject({
          embedding: Option.none(),
          triggers: [],
          memberships: [{ storyId: "launch", standing: "live" }],
        });
        expect(unitFor(conversationUnitKey(quietCard))).toMatchObject({
          embedding: Option.none(),
          triggers: [],
          memberships: [],
        });
        expect(unitFor(conversationUnitKey(waiting))).toMatchObject({
          eligible: false,
          triggers: ["phase"],
        });
        expect(unitFor(callUnitKey(callId))).toMatchObject({
          kind: "call",
          triggers: ["callSummary"],
        });
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ASSIGN_TEST_TIMEOUT,
  );

  it.effect(
    "silences triggers on a conversation made only of imported history, at any age",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const [imported, answered, liveOld, liveFresh] = yield* Effect.all(
          Array.makeBy(4, () => seedConversation(ALL_HANDS_TEAM_ID)),
        );

        yield* TestClock.setTime(MONTH_ON.getTime());
        yield* linkToImport({ teamId: ALL_HANDS_TEAM_ID, postIds: [imported, answered] });
        yield* db.teamMessageBoardPostComment.create({
          data: {
            id: `${answered}-reply`,
            postId: answered,
            authorId: AUSTIN_MEMBER_ID,
            content: textDocument("Picking this back up after the import."),
            createdAt: AN_HOUR_AGO,
          },
        });
        yield* Effect.forEach(
          [
            { id: imported, phaseChangedAt: ASSIGN_LATER },
            { id: answered, phaseChangedAt: ASSIGN_LATER },
            { id: liveOld, phaseChangedAt: ASSIGN_LATER },
            { id: liveFresh, phaseChangedAt: AN_HOUR_AGO },
          ],
          ({ id, phaseChangedAt }) =>
            db.conversationCard.update({ where: { id }, data: { phase: "done", phaseChangedAt } }),
        );
        yield* seedUnits(
          Array.map([imported, answered, liveOld, liveFresh], (postId) => ({
            sourceKey: conversationUnitKey(postId),
            sourceId: postId,
          })),
        );

        const units = yield* loadCascadeUnits({
          organizationId: REINTERSECT_ORG_ID,
          roomKey: "workspace",
          unitKeys: Array.map([imported, answered, liveOld, liveFresh], conversationUnitKey),
        });
        const triggersOf = (postId: string) =>
          Array.findFirst(units, (unit) => unit.sourceId === postId).pipe(
            Option.map(({ triggers }) => triggers),
            Option.getOrThrow,
          );

        expect(triggersOf(imported)).toStrictEqual([]);
        expect(triggersOf(answered)).toStrictEqual(["phase"]);
        expect(triggersOf(liveOld)).toStrictEqual(["phase"]);
        expect(triggersOf(liveFresh)).toStrictEqual(["phase"]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ASSIGN_TEST_TIMEOUT,
  );
});

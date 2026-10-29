import type { CallSummary } from "@reintersect/calls";
import type { ConversationPhase } from "@reintersect/database/generatedClient";
import type { CascadeUnit } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { CALL_SUMMARY_SCHEMA_VERSION } from "@reintersect/calls";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { circleStoryGate } from "@reintersect/effect/schema";
import { gateColumns } from "@reintersect/zero/helpers";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect, Layer, Option } from "effect";
import { seedConversation } from "#circleChat/proactive/testFixtures";
import { callUnitKey, conversationUnitKey } from "#stories/units/types";
import { BackgroundJobsTestLayer } from "#testFixtures/backgroundJobs";
import { applyCascade } from "./apply.ts";
import {
  ASSIGN_AT,
  ASSIGN_LATER,
  ASSIGN_TEST_TIMEOUT,
  seedStory,
  sourceRow,
} from "./testFixtures.ts";

const MomentsTestLayer = Layer.merge(createAllDbsLayer({ seed: true }), BackgroundJobsTestLayer);

const AGREED_AGAIN = new Date("2026-10-07T09:00:00.000Z");

const CALL_STARTED = new Date("2026-10-03T15:00:00.000Z");

const FRIDAY = "Ship the pricing page on Friday.";

const MONDAY = "Ship the pricing page on Monday.";

const SUMMARY = {
  schemaVersion: CALL_SUMMARY_SCHEMA_VERSION,
  headline: "Launch date",
  overview: { text: "The team settled the launch date.", cites: ["s0"] },
  purposes: ["decide"],
  counterpart: null,
  nextSteps: [],
  topics: [],
} satisfies CallSummary;

const unitOf = (kind: "conversation" | "call", sourceId: string) =>
  ({
    unitKey: kind === "call" ? callUnitKey(sourceId) : conversationUnitKey(sourceId),
    kind,
    sourceId,
    gate: Option.none(),
    eligible: true,
    embedding: Option.none(),
    startedAt: kind === "call" ? CALL_STARTED : ASSIGN_AT,
    lastActivityAt: ASSIGN_LATER,
    memberships: [],
    triggers: [],
  }) satisfies CascadeUnit;

interface CardStateOptions {
  readonly phase: ConversationPhase;
  readonly statement: string | null;
  readonly at: Date | null;
}

const setCard = (postId: string, { phase, statement, at }: CardStateOptions) =>
  Effect.flatMap(PrismaService, (db) =>
    db.conversationCard.update({
      where: { id: postId },
      data: { phase, agreedStatement: statement, agreedAt: at },
    }),
  );

const momentOf = (storyId: string, sourceKey: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.storySource.findUniqueOrThrow({
      where: { storyId_sourceKey: { storyId, sourceKey } },
      select: { momentKind: true, momentTitle: true, occurredAt: true },
    }),
  );

interface SeedCallOptions {
  readonly title: string | null;
}

const seedCall = Effect.fn("test.assign.seedCall")(function* ({ title }: SeedCallOptions) {
  const db = yield* PrismaService;

  const id = createId();
  const postId = yield* seedConversation(ALL_HANDS_TEAM_ID);

  yield* db.call.create({
    data: {
      id,
      organizationId: REINTERSECT_ORG_ID,
      teamId: ALL_HANDS_TEAM_ID,
      postId,
      createdById: BRUNO_MEMBER_ID,
      status: "ended",
      shareToken: `${id}-share`,
      roomName: `call_${id}`,
      title,
      summary: SUMMARY,
      summaryAt: ASSIGN_LATER,
      startedAt: CALL_STARTED,
      endedAt: ASSIGN_LATER,
    },
  });

  return id;
});

const assign = (unit: CascadeUnit) =>
  applyCascade({
    organizationId: REINTERSECT_ORG_ID,
    assignments: [{ unit, storyId: "launch", rule: "similar", score: 0.8 }],
    refreshed: [],
    gone: [],
  });

const refresh = (unit: CascadeUnit) =>
  applyCascade({
    organizationId: REINTERSECT_ORG_ID,
    assignments: [],
    refreshed: [unit],
    gone: [],
  });

describe("applyCascade Agreed and call moments", () => {
  it.effect(
    "marks the Agreed statement, retitles it, keeps it once the conversation moves on and clears it on reopen",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const post = yield* seedConversation(ALL_HANDS_TEAM_ID);
        const sourceKey = conversationUnitKey(post);
        const unit = unitOf("conversation", post);

        yield* setCard(post, { phase: "agreed", statement: `  ${FRIDAY}  `, at: ASSIGN_LATER });
        yield* seedStory("launch");
        yield* seedStory("pricing");
        yield* db.storySource.create({
          data: sourceRow({ storyId: "pricing", sourceKey, postId: post, state: "removed" }),
        });
        yield* assign(unit);

        const agreed = yield* momentOf("launch", sourceKey);

        yield* setCard(post, { phase: "agreed", statement: MONDAY, at: AGREED_AGAIN });
        yield* refresh(unit);

        const retitled = yield* momentOf("launch", sourceKey);

        yield* setCard(post, { phase: "doing", statement: null, at: AGREED_AGAIN });
        yield* refresh(unit);

        const movedOn = yield* momentOf("launch", sourceKey);

        yield* setCard(post, { phase: "discussing", statement: null, at: AGREED_AGAIN });
        yield* refresh(unit);

        const reopened = yield* momentOf("launch", sourceKey);

        expect(agreed).toStrictEqual({
          momentKind: "agreed",
          momentTitle: FRIDAY,
          occurredAt: ASSIGN_LATER,
        });
        expect(retitled).toStrictEqual({
          momentKind: "agreed",
          momentTitle: MONDAY,
          occurredAt: AGREED_AGAIN,
        });
        expect(movedOn).toStrictEqual(retitled);
        expect(reopened).toStrictEqual({
          momentKind: null,
          momentTitle: null,
          occurredAt: ASSIGN_AT,
        });
        expect(yield* momentOf("pricing", sourceKey)).toMatchObject({ momentKind: null });
      }).pipe(Effect.provide(MomentsTestLayer)),
    ASSIGN_TEST_TIMEOUT,
  );

  it.effect(
    "never invents a handshake without an agreedAt or for a source that joins after the conversation moved on",
    () =>
      Effect.gen(function* () {
        const pending = yield* seedConversation(ALL_HANDS_TEAM_ID);
        const progressed = yield* seedConversation(ALL_HANDS_TEAM_ID);

        yield* setCard(pending, { phase: "agreed", statement: FRIDAY, at: null });
        yield* setCard(progressed, { phase: "doing", statement: null, at: ASSIGN_LATER });
        yield* seedStory("launch");
        yield* assign(unitOf("conversation", pending));
        yield* assign(unitOf("conversation", progressed));

        const none = { momentKind: null, momentTitle: null, occurredAt: ASSIGN_AT };

        expect(yield* momentOf("launch", conversationUnitKey(pending))).toStrictEqual(none);
        expect(yield* momentOf("launch", conversationUnitKey(progressed))).toStrictEqual(none);
      }).pipe(Effect.provide(MomentsTestLayer)),
    ASSIGN_TEST_TIMEOUT,
  );

  it.effect(
    "marks a call source as a call moment at its start, titled by the call or else its headline",
    () =>
      Effect.gen(function* () {
        const titled = yield* seedCall({ title: "Pricing review" });
        const blank = yield* seedCall({ title: "  " });

        yield* seedStory("launch");
        yield* assign(unitOf("call", titled));
        yield* assign(unitOf("call", blank));

        expect(yield* momentOf("launch", callUnitKey(titled))).toStrictEqual({
          momentKind: "call",
          momentTitle: "Pricing review",
          occurredAt: CALL_STARTED,
        });
        expect(yield* momentOf("launch", callUnitKey(blank))).toStrictEqual({
          momentKind: "call",
          momentTitle: "Launch date",
          occurredAt: CALL_STARTED,
        });
      }).pipe(Effect.provide(MomentsTestLayer)),
    ASSIGN_TEST_TIMEOUT,
  );

  it.effect(
    "never writes a statement onto a source still held wider than its conversation, but always clears",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const post = yield* seedConversation(ALL_HANDS_TEAM_ID);
        const sourceKey = conversationUnitKey(post);
        const gate = circleStoryGate(ALL_HANDS_TEAM_ID);
        const unit = { ...unitOf("conversation", post), gate: Option.some(gate) };

        yield* seedStory("wide");
        yield* seedStory("narrow");
        yield* db.storySource.createMany({
          data: [
            {
              ...sourceRow({ storyId: "wide", sourceKey, postId: post, state: "active" }),
              momentKind: "agreed",
              momentTitle: FRIDAY,
            },
            {
              ...sourceRow({ storyId: "narrow", sourceKey, postId: post, state: "active" }),
              ...gateColumns(gate),
            },
          ],
        });
        yield* setCard(post, { phase: "agreed", statement: MONDAY, at: AGREED_AGAIN });
        yield* refresh(unit);

        const wide = yield* momentOf("wide", sourceKey);
        const narrow = yield* momentOf("narrow", sourceKey);

        yield* setCard(post, { phase: "discussing", statement: null, at: AGREED_AGAIN });
        yield* refresh(unit);

        expect(wide).toStrictEqual({
          momentKind: "agreed",
          momentTitle: FRIDAY,
          occurredAt: ASSIGN_AT,
        });
        expect(narrow).toStrictEqual({
          momentKind: "agreed",
          momentTitle: MONDAY,
          occurredAt: AGREED_AGAIN,
        });
        expect(yield* momentOf("wide", sourceKey)).toMatchObject({ momentKind: null });
        expect(yield* momentOf("narrow", sourceKey)).toMatchObject({ momentKind: null });
      }).pipe(Effect.provide(MomentsTestLayer)),
    ASSIGN_TEST_TIMEOUT,
  );
});

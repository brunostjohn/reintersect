import type { StorySourceKind } from "@reintersect/database/generatedClient";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect, Option, Order } from "effect";
import { seedConversation, seedProactive } from "#circleChat/proactive/testFixtures";
import { STORY_EMBEDDING_DEFAULT_MODEL } from "#stories/config";
import { agentChatUnitKey, callUnitKey, conversationUnitKey } from "#stories/units/types";
import { loadEdgeSignals } from "./features.ts";
import { STORY_EMBEDDING_DIMENSIONS } from "./types.ts";

const AT = new Date("2026-10-01T09:00:00.000Z");

const LATER = new Date("2026-10-03T09:00:00.000Z");

const VECTOR = Array.makeBy(STORY_EMBEDDING_DIMENSIONS, (index) => (index === 0 ? 1 : 0));

interface UnitRowOptions {
  readonly kind: StorySourceKind;
  readonly sourceKey: string;
  readonly sourceId: string;
  readonly roomKey?: string;
  readonly embedding?: ReadonlyArray<number>;
  readonly embeddingModel?: string;
}

const unitRow = ({
  kind,
  sourceKey,
  sourceId,
  roomKey = "workspace",
  embedding = [],
  embeddingModel,
}: UnitRowOptions) => ({
  organizationId: REINTERSECT_ORG_ID,
  kind,
  sourceKey,
  sourceId,
  gateKey: "story",
  roomKey,
  eligible: true,
  textHash: `hash-${sourceKey}`,
  embedding: [...embedding],
  embeddingModel: embeddingModel ?? null,
  startedAt: AT,
  lastActivityAt: LATER,
  participantIds: [BRUNO_MEMBER_ID],
  entityKeys: [`project:${sourceId}`],
  resourceKeys: ["linear:ENG-1"],
});

const byUnitKey = Order.mapInput(
  Order.string,
  (unit: { readonly unitKey: string }) => unit.unitKey,
);

interface LinkSortKey {
  readonly kind: string;
  readonly source: string;
}

const byExplicitLink = Order.combine(
  Order.mapInput(Order.string, (link: LinkSortKey) => link.kind),
  Order.mapInput(Order.string, (link: LinkSortKey) => link.source),
);

describe("loadEdgeSignals", () => {
  it.effect("loads explicit links and similar scores between the room's units only", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const [p1, p2, p3, p4, p5] = yield* Effect.all(
        Array.makeBy(5, () => seedConversation(ALL_HANDS_TEAM_ID)),
      );
      const callId = createId();
      const agentChatId = createId();
      const [k1, k2, k3, k4, k5] = Array.map([p1, p2, p3, p4, p5], conversationUnitKey);
      const callKey = callUnitKey(callId);
      const agentKey = agentChatUnitKey(agentChatId);

      yield* db.storyUnit.createMany({
        data: [
          unitRow({
            kind: "conversation",
            sourceKey: k1,
            sourceId: p1,
            embedding: VECTOR,
            embeddingModel: STORY_EMBEDDING_DEFAULT_MODEL,
          }),
          unitRow({
            kind: "conversation",
            sourceKey: k2,
            sourceId: p2,
            embedding: VECTOR,
            embeddingModel: "voyageai/voyage-4-lite",
          }),
          unitRow({
            kind: "conversation",
            sourceKey: k3,
            sourceId: p3,
            embedding: [1, 0],
            embeddingModel: STORY_EMBEDDING_DEFAULT_MODEL,
          }),
          unitRow({ kind: "conversation", sourceKey: k4, sourceId: p4 }),
          unitRow({ kind: "conversation", sourceKey: k5, sourceId: p5, roomKey: "circle:other" }),
          unitRow({ kind: "call", sourceKey: callKey, sourceId: callId }),
          unitRow({ kind: "agentChat", sourceKey: agentKey, sourceId: agentChatId }),
        ],
      });
      yield* db.postLink.createMany({
        data: [
          { organizationId: REINTERSECT_ORG_ID, fromPostId: p1, toPostId: p2, kind: "mention" },
          { organizationId: REINTERSECT_ORG_ID, fromPostId: p1, toPostId: p5, kind: "mention" },
          {
            organizationId: REINTERSECT_ORG_ID,
            fromPostId: p2,
            toPostId: p3,
            kind: "similar",
            score: 0.7,
          },
          {
            organizationId: REINTERSECT_ORG_ID,
            fromPostId: p1,
            toPostId: p3,
            kind: "similar",
            score: 0.9,
            dismissedAt: LATER,
          },
        ],
      });
      yield* db.call.create({
        data: {
          id: callId,
          organizationId: REINTERSECT_ORG_ID,
          teamId: ALL_HANDS_TEAM_ID,
          postId: p3,
          createdById: BRUNO_MEMBER_ID,
          status: "ended",
          shareToken: `${callId}-share`,
          roomName: `call_${callId}`,
        },
      });
      yield* db.teamMessageBoardPostEvent.create({
        data: {
          id: `${callId}-topic`,
          kind: "callTopic",
          rootPostId: p3,
          sortPath: `${callId}-topic`,
          callId,
          callTopicIndex: 0,
        },
      });
      yield* db.memberAgentConversation.create({
        data: {
          id: agentChatId,
          memberId: BRUNO_MEMBER_ID,
          organizationId: REINTERSECT_ORG_ID,
          initiatedFromPostId: p4,
        },
      });
      yield* db.teamMessageBoardPost.update({ where: { id: p2 }, data: { mergedIntoPostId: p1 } });

      const unhelpfulId = createId();

      yield* seedProactive({ at: AT, postId: p3, relatedPostId: p4, kind: "overlap" });
      yield* seedProactive({
        at: AT,
        postId: p1,
        relatedPostId: p4,
        kind: "overlap",
        dismissedAt: LATER,
      });
      yield* seedProactive({
        at: AT,
        postId: p2,
        relatedPostId: p4,
        kind: "overlap",
        messageId: unhelpfulId,
      });
      yield* db.proactiveMessage.update({
        where: { messageId: unhelpfulId },
        data: { feedback: "unhelpful" },
      });

      const signals = yield* loadEdgeSignals({
        organizationId: REINTERSECT_ORG_ID,
        roomKey: "workspace",
        unitKeys: [k1, k2, k3, k4, k5, callKey, agentKey, k1],
      });

      expect(Array.sort(signals.explicit, byExplicitLink)).toStrictEqual(
        Array.sort(
          [
            { kind: "mention", source: k1, target: k2 },
            { kind: "callTopic", source: callKey, target: k3 },
            { kind: "initiatedFrom", source: agentKey, target: k4 },
            { kind: "merged", source: k2, target: k1 },
            { kind: "overlap", source: k3, target: k4 },
          ],
          byExplicitLink,
        ),
      );
      expect(signals.similar).toStrictEqual([{ source: k2, target: k3, score: 0.7 }]);
      expect(
        Array.map(Array.sort(signals.units, byUnitKey), ({ unitKey, embedding }) => ({
          unitKey,
          embedded: Option.isSome(embedding),
        })),
      ).toStrictEqual(
        Array.sort(
          [
            { unitKey: k1, embedded: true },
            { unitKey: k2, embedded: false },
            { unitKey: k3, embedded: false },
            { unitKey: k4, embedded: false },
            { unitKey: callKey, embedded: false },
            { unitKey: agentKey, embedded: false },
          ],
          byUnitKey,
        ),
      );
      expect(
        Array.findFirst(signals.units, ({ unitKey }) => unitKey === k1).pipe(
          Option.flatMap(({ embedding }) => embedding),
        ),
      ).toStrictEqual(Option.some(VECTOR));
      expect(
        Array.findFirst(signals.units, ({ unitKey }) => unitKey === k4).pipe(Option.getOrThrow),
      ).toMatchObject({
        participantIds: [BRUNO_MEMBER_ID],
        entityKeys: [`project:${p4}`],
        resourceKeys: ["linear:ENG-1"],
        startedAt: AT,
        lastActivityAt: LATER,
      });
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("returns empty signals without querying links when no unit is in the room", () =>
    Effect.gen(function* () {
      const signals = yield* loadEdgeSignals({
        organizationId: REINTERSECT_ORG_ID,
        roomKey: "workspace",
        unitKeys: [],
      });

      expect(signals).toStrictEqual({ units: [], explicit: [], similar: [] });
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});

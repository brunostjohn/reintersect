import type { MemoryEntityType } from "@reintersect/agent-memory/schema";
import type { PassportSubject } from "./types";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { AgentMemory } from "@reintersect/agent-memory";
import { normalizeEntityName } from "@reintersect/agent-memory/schema";
import { PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { MeilisearchTestLayer } from "@reintersect/effect/test/meilisearch";
import { RedisTestLayer } from "@reintersect/effect/test/redis";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect, Layer, Option, Schema, TestClock } from "effect";
import { PassportSchema } from "#schema/passport";
import { computePassport } from "./compute";
import { PASSPORT_MIN_NODES } from "./constants";
import { seedPassportCircle, seedPassportPerson } from "./testFixtures";

const NOW = Date.UTC(2026, 9, 7, 9);
const JOINED_AT = new Date(Date.UTC(2026, 2, 2));
const CIRCLE_JOINED_AT = new Date(Date.UTC(2026, 2, 9));
const FIRST_MEMORY_AT = Date.UTC(2026, 0, 5);
const DAY = 86_400_000;
const TOPICS_PER_MEMORY = 5;

const testLayer = AgentMemory.DefaultWithoutDependencies.pipe(
  Layer.provideMerge(
    Layer.mergeAll(createAllDbsLayer({ seed: true }), MeilisearchTestLayer, RedisTestLayer),
  ),
);

interface SeedEntity {
  readonly name: string;
  readonly type: MemoryEntityType;
  readonly memberId?: string;
}

interface SeedTopicsOptions {
  readonly owner: PassportSubject;
  readonly count: number;
  readonly scope: "member" | "workspace";
  readonly extra?: ReadonlyArray<SeedEntity>;
}

const seedTopics = Effect.fn("test.passport.seedTopics")(function* ({
  owner,
  count,
  scope,
  extra = [],
}: SeedTopicsOptions) {
  const db = yield* PrismaService;

  const scopeRow =
    scope === "member"
      ? {
          scopeKind: "member" as const,
          scopeKey: `member:${owner.memberId}`,
          memberId: owner.memberId,
        }
      : { scopeKind: "workspace" as const, scopeKey: `workspace:${REINTERSECT_ORG_ID}` };
  const entities: ReadonlyArray<SeedEntity> = [
    ...Array.makeBy(count, (index) => ({
      name: `Topic ${owner.memberId.slice(0, 6)} ${index + 1}`,
      type: "project" as const,
    })),
    ...extra,
  ];
  const memories = Array.map(Array.chunksOf(entities, TOPICS_PER_MEMORY), (chunk, index) => ({
    id: createId(),
    at: new Date(FIRST_MEMORY_AT + index * DAY),
    entities: chunk,
  }));

  yield* db.agentMemory.createMany({
    data: Array.map(memories, ({ id, at }) => ({
      ...scopeRow,
      id,
      organizationId: REINTERSECT_ORG_ID,
      kind: "knowledge" as const,
      text: id,
      contentHash: id,
      createdAt: at,
      updatedAt: at,
    })),
  });
  yield* db.agentMemoryEntity.createMany({
    data: Array.flatMap(memories, ({ id, at, entities: chunk }) =>
      Array.map(chunk, (entity) => ({
        organizationId: REINTERSECT_ORG_ID,
        scopeKey: scopeRow.scopeKey,
        memoryId: id,
        name: entity.name,
        normalizedName: normalizeEntityName(entity.name),
        type: entity.type,
        memberId: entity.memberId ?? null,
        createdAt: at,
      })),
    ),
  });
});

interface SeedDirectMessagesOptions {
  readonly from: string;
  readonly to: string;
  readonly messageCount: number;
}

const seedDirectMessages = Effect.fn("test.passport.seedDirectMessages")(function* (
  options: SeedDirectMessagesOptions,
) {
  const db = yield* PrismaService;

  yield* db.memberChatConversation.create({
    data: {
      fromMemberId: options.from,
      toMemberId: options.to,
      messageCount: options.messageCount,
    },
  });
});

describe("computePassport", () => {
  it.effect(
    "builds the passport around the bearer and maps chapter people onto the map",
    Effect.fn(function* () {
      yield* TestClock.setTime(NOW);

      const bearer = yield* seedPassportPerson({
        name: "Bea Bearer",
        image: "userProfiles/bea.png",
        joinedAt: JOINED_AT,
      });
      const pia = yield* seedPassportPerson({ name: "Pia Peer" });
      const quinn = yield* seedPassportPerson({ name: "Quinn Quiet" });

      yield* seedPassportCircle([
        { memberId: bearer.memberId, joinedAt: CIRCLE_JOINED_AT },
        { memberId: pia.memberId },
      ]);
      yield* seedTopics({
        owner: bearer,
        count: 44,
        scope: "member",
        extra: [{ name: "Pia", type: "person", memberId: pia.memberId }],
      });
      yield* seedDirectMessages({ from: bearer.memberId, to: pia.memberId, messageCount: 4 });
      yield* seedDirectMessages({ from: bearer.memberId, to: quinn.memberId, messageCount: 2 });

      const passport = Option.getOrThrow(yield* computePassport(bearer));
      const [self] = passport.nodes;
      const piaNode = Array.findFirstIndex(
        passport.nodes,
        (node) => node.memberId === pia.memberId,
      );

      yield* Schema.validate(PassportSchema)(passport);

      expect(self).toMatchObject({ band: "self", memberId: bearer.memberId, radius: 0 });
      expect(passport.nodes.length - 1).toBeGreaterThanOrEqual(40);
      expect(passport.nodes[Option.getOrThrow(piaNode)]).toMatchObject({ name: "Pia Peer" });
      expect(passport.bearer).toMatchObject({
        memberId: bearer.memberId,
        firstName: "Bea",
        joinedAt: JOINED_AT.getTime(),
      });
      expect(passport.readout).toMatchObject({
        circles: 1,
        circleJoinedAt: [CIRCLE_JOINED_AT.getTime()],
        people: 1,
      });
      expect(passport.timeline).toStrictEqual({ startAt: FIRST_MEMORY_AT, endAt: NOW });
      expect(
        Array.map(passport.chapters.people ?? [], ({ memberId, node }) => ({ memberId, node })),
      ).toStrictEqual([
        { memberId: pia.memberId, node: Option.getOrThrow(piaNode) },
        { memberId: quinn.memberId, node: null },
      ]);
    }, Effect.provide(testLayer)),
  );

  it.effect(
    "is not eligible below forty readable names",
    Effect.fn(function* () {
      yield* TestClock.setTime(NOW);

      const bearer = yield* seedPassportPerson({ name: "Bea Bearer" });
      const pia = yield* seedPassportPerson({ name: "Pia Peer" });

      yield* seedTopics({ owner: bearer, count: 20, scope: "member" });
      yield* seedDirectMessages({ from: bearer.memberId, to: pia.memberId, messageCount: 4 });

      expect(Option.isNone(yield* computePassport(bearer))).toBe(true);
    }, Effect.provide(testLayer)),
  );

  it.effect(
    "is not eligible when no chapter has anything to show",
    Effect.fn(function* () {
      const memory = yield* AgentMemory;

      yield* TestClock.setTime(NOW);

      const bearer = yield* seedPassportPerson({ name: "Bea Bearer" });
      const author = yield* seedPassportPerson({ name: "Ash Author" });

      yield* seedTopics({ owner: author, count: 45, scope: "workspace" });

      const graph = yield* memory.graph.readable({ subject: bearer });

      expect(graph.nodes.length).toBeGreaterThan(PASSPORT_MIN_NODES);
      expect(Option.isNone(yield* computePassport(bearer))).toBe(true);
    }, Effect.provide(testLayer)),
  );

  it.effect(
    "is not eligible once the bearer is deactivated",
    Effect.fn(function* () {
      yield* TestClock.setTime(NOW);

      const bearer = yield* seedPassportPerson({ name: "Bea Bearer", deactivated: true });
      const pia = yield* seedPassportPerson({ name: "Pia Peer" });

      yield* seedTopics({ owner: bearer, count: 45, scope: "member" });
      yield* seedDirectMessages({ from: bearer.memberId, to: pia.memberId, messageCount: 4 });

      expect(Option.isNone(yield* computePassport(bearer))).toBe(true);
    }, Effect.provide(testLayer)),
  );
});

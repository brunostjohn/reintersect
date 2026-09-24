import type { MemoryScope, MemorySubject } from "#schema/index";
import { describe, expect, it } from "@effect/vitest";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect, Option } from "effect";
import { latestWorkState } from "./latestWorkState";

const BRUNO: MemorySubject = {
  memberId: BRUNO_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: BRUNO_USER_ID,
};

const MEMBER_SCOPE: MemoryScope = {
  kind: "member",
  organizationId: REINTERSECT_ORG_ID,
  memberId: BRUNO_MEMBER_ID,
};

const MEMBER_SCOPE_KEY = `member:${BRUNO_MEMBER_ID}`;

const OLDER_ID = "mem0workstateold00000001";
const NEWER_ID = "mem0workstatenew00000001";

interface SeedWorkStateOptions {
  readonly createdAt: string;
  readonly entity: string;
  readonly id: string;
  readonly text: string;
}

const seedWorkState = Effect.fn("latestWorkState.test.seed")(function* ({
  createdAt,
  entity,
  id,
  text,
}: SeedWorkStateOptions) {
  const db = yield* PrismaService;

  const recordedAt = new Date(createdAt);

  return yield* db.agentMemory.create({
    data: {
      id,
      organizationId: REINTERSECT_ORG_ID,
      scopeKind: "member",
      scopeKey: MEMBER_SCOPE_KEY,
      memberId: BRUNO_MEMBER_ID,
      kind: "work_state",
      text,
      contentHash: id,
      createdAt: recordedAt,
      updatedAt: recordedAt,
      entities: {
        create: {
          organizationId: REINTERSECT_ORG_ID,
          scopeKey: MEMBER_SCOPE_KEY,
          name: entity,
          normalizedName: entity.toLowerCase(),
          type: "system",
          createdAt: recordedAt,
        },
      },
    },
    select: { id: true },
  });
});

const seedBoth = Effect.gen(function* () {
  yield* seedWorkState({
    createdAt: "2026-08-01T09:00:00.000Z",
    entity: "Meilisearch",
    id: OLDER_ID,
    text: "Bruno was rebuilding the search index.",
  });
  yield* seedWorkState({
    createdAt: "2026-09-14T09:00:00.000Z",
    entity: "Zero",
    id: NEWER_ID,
    text: "Bruno is migrating the queue to Zero.",
  });
});

describe("latestWorkState", () => {
  it.effect(
    "returns the newest work state inside the window and nothing from before it",
    () =>
      Effect.gen(function* () {
        yield* seedBoth;

        const found = yield* latestWorkState({
          notBefore: new Date("2026-09-08T09:00:00.000Z"),
          scope: MEMBER_SCOPE,
          subject: BRUNO,
        });
        const outside = yield* latestWorkState({
          notBefore: new Date("2026-09-20T09:00:00.000Z"),
          scope: MEMBER_SCOPE,
          subject: BRUNO,
        });

        expect(Option.map(found, ({ id }) => id)).toStrictEqual(Option.some(NEWER_ID));
        expect(Option.map(found, ({ entities }) => entities)).toStrictEqual(Option.some(["zero"]));
        expect(Option.isNone(outside)).toBe(true);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "leaves out a superseded row",
    () =>
      Effect.gen(function* () {
        yield* seedBoth;

        const db = yield* PrismaService;

        yield* db.agentMemory.update({
          where: { id: NEWER_ID },
          data: { supersededAt: new Date("2026-09-15T09:00:00.000Z") },
          select: { id: true },
        });

        const found = yield* latestWorkState({
          notBefore: new Date("2026-07-08T09:00:00.000Z"),
          scope: MEMBER_SCOPE,
          subject: BRUNO,
        });

        expect(Option.map(found, ({ id }) => id)).toStrictEqual(Option.some(OLDER_ID));
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );
});

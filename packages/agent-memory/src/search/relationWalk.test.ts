import type { MemoryScope, MemorySubject } from "#schema/index";
import { describe, expect, it } from "@effect/vitest";
import {
  BRUNO_MEMBER_ID,
  BRUNO_MEMORY_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  REINTERSECT_WORKSPACE_MEMORY_ID,
} from "@reintersect/database";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect } from "effect";
import { walkEntityRelations } from "./relationWalk";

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

const WORKSPACE_SCOPE: MemoryScope = { kind: "workspace", organizationId: REINTERSECT_ORG_ID };

const MEMBER_SCOPE: MemoryScope = {
  kind: "member",
  organizationId: REINTERSECT_ORG_ID,
  memberId: BRUNO_MEMBER_ID,
};

const WORKSPACE_SCOPE_KEY = `workspace:${REINTERSECT_ORG_ID}`;
const MEMBER_SCOPE_KEY = `member:${BRUNO_MEMBER_ID}`;

const testLayer = createAllDbsLayer({ seed: true });

interface SeedRelationOptions {
  readonly memoryId: string;
  readonly object: string;
  readonly relation: string;
  readonly scopeKey: string;
  readonly subject: string;
}

const seedRelation = Effect.fn("relationWalk.test.seedRelation")(function* ({
  memoryId,
  object,
  relation,
  scopeKey,
  subject,
}: SeedRelationOptions) {
  const db = yield* PrismaService;

  return yield* db.agentMemoryRelation.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      scopeKey,
      memoryId,
      subjectName: subject,
      subjectNormalized: subject.toLowerCase(),
      relation,
      objectName: object,
      objectNormalized: object.toLowerCase(),
    },
    select: { id: true },
  });
});

const seedChain = Effect.gen(function* () {
  yield* seedRelation({
    memoryId: REINTERSECT_WORKSPACE_MEMORY_ID,
    object: "Postgres",
    relation: "depends_on",
    scopeKey: WORKSPACE_SCOPE_KEY,
    subject: "Zero",
  });
  yield* seedRelation({
    memoryId: REINTERSECT_WORKSPACE_MEMORY_ID,
    object: "Railway",
    relation: "hosted_on",
    scopeKey: WORKSPACE_SCOPE_KEY,
    subject: "Postgres",
  });
});

const triple = ({
  subject,
  relation,
  object,
  hop,
}: {
  subject: string;
  relation: string;
  object: string;
  hop: number;
}) => `${hop}:${subject} ${relation} ${object}`;

describe("walkEntityRelations", () => {
  it.effect(
    "returns only the name's own connections at depth 1",
    () =>
      Effect.gen(function* () {
        yield* seedChain;

        const relations = yield* walkEntityRelations({
          depth: 1,
          entity: "Zero",
          scopes: [WORKSPACE_SCOPE],
          subject: BRUNO,
        });

        expect(relations.map(triple)).toStrictEqual(["1:Zero depends_on Postgres"]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "follows each connected name one step further at depth 2 without repeating the first step",
    () =>
      Effect.gen(function* () {
        yield* seedChain;

        const relations = yield* walkEntityRelations({
          depth: 2,
          entity: "Zero",
          scopes: [WORKSPACE_SCOPE],
          subject: BRUNO,
        });

        expect(relations.map(triple)).toStrictEqual([
          "1:Zero depends_on Postgres",
          "2:Postgres hosted_on Railway",
        ]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "stops at the limit before taking the second step",
    () =>
      Effect.gen(function* () {
        yield* seedChain;

        const relations = yield* walkEntityRelations({
          depth: 2,
          entity: "Zero",
          limit: 1,
          scopes: [WORKSPACE_SCOPE],
          subject: BRUNO,
        });

        expect(relations.map(({ hop }) => hop)).toStrictEqual([1]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "never reaches a second-step connection the caller cannot read",
    () =>
      Effect.gen(function* () {
        yield* seedRelation({
          memoryId: REINTERSECT_WORKSPACE_MEMORY_ID,
          object: "Bruno St John",
          relation: "owned_by",
          scopeKey: WORKSPACE_SCOPE_KEY,
          subject: "Zero",
        });
        yield* seedRelation({
          memoryId: BRUNO_MEMORY_ID,
          object: "Ines",
          relation: "partner_of",
          scopeKey: MEMBER_SCOPE_KEY,
          subject: "Bruno St John",
        });

        const own = yield* walkEntityRelations({
          depth: 2,
          entity: "Zero",
          scopes: [WORKSPACE_SCOPE, MEMBER_SCOPE],
          subject: BRUNO,
        });
        const other = yield* walkEntityRelations({
          depth: 2,
          entity: "Zero",
          scopes: [WORKSPACE_SCOPE, MEMBER_SCOPE],
          subject: FABIA,
        });

        expect(own.map(({ hop }) => hop)).toStrictEqual([1, 2]);
        expect(other.map(({ hop }) => hop)).toStrictEqual([1]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});

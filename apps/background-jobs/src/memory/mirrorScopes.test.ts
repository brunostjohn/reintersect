import type { MemoryRecordOperation, MemoryScope, MemoryWrite } from "@reintersect/agent-memory";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  createAllDbsLayer,
  FRENS_TEAM_ID,
  REINTERSECT_ORG_ID,
} from "@reintersect/zero/test";
import { Effect } from "effect";
import { mirrorScopeOperations } from "#memory/mirrorScopes";

const RECORDED_AT = new Date("2026-09-17T09:00:00.000Z");

const FROM_SCOPE: MemoryScope = {
  kind: "circle",
  organizationId: REINTERSECT_ORG_ID,
  teamId: ALL_HANDS_TEAM_ID,
};

const TO_SCOPE: MemoryScope = {
  kind: "circle",
  organizationId: REINTERSECT_ORG_ID,
  teamId: FRENS_TEAM_ID,
};

const MEMBER_SCOPE: MemoryScope = {
  kind: "member",
  organizationId: REINTERSECT_ORG_ID,
  memberId: BRUNO_MEMBER_ID,
};

const MIRRORED_TEXT = "Reintersect mirrors a Linear event into every linked circle.";
const PRIVATE_TEXT = "Bruno keeps his own reading list.";
const REPLACEMENT_TEXT = "Reintersect mirrors a Linear event into every linked circle, once.";

const TARGET_ID = "mem0mirrortargetrow00001";
const TWIN_ID = "mem0mirrortwinrow0000001";
const STALE_TWIN_ID = "mem0mirrorstaletwin00001";
const SHARED_HASH = "mirrorsharedcontenthash0";

const write = (scope: MemoryScope, text: string): MemoryWrite => ({
  scope,
  kind: "knowledge",
  text,
  salience: "detail",
  aboutMemberId: null,
  validUntil: null,
  dueAt: null,
  tag: null,
  provenance: [],
  entities: [],
  relations: [],
  extractionVersion: null,
  recordedAt: RECORDED_AT,
});

const addition = (scope: MemoryScope, text: string): MemoryRecordOperation => ({
  operation: "add",
  memory: write(scope, text),
});

const supersede = (supersedesId: string, text: string): MemoryRecordOperation => ({
  operation: "supersede",
  supersedesId,
  memory: write(FROM_SCOPE, text),
});

interface SeedRowOptions {
  readonly forgotten?: boolean;
  readonly id: string;
  readonly teamId: string;
}

const seedCircleMemory = Effect.fn("mirrorScopes.test.seedCircleMemory")(function* ({
  forgotten = false,
  id,
  teamId,
}: SeedRowOptions) {
  const db = yield* PrismaService;

  yield* db.agentMemory.create({
    data: {
      id,
      organizationId: REINTERSECT_ORG_ID,
      scopeKind: "circle",
      scopeKey: `circle:${teamId}`,
      teamId,
      kind: "knowledge",
      text: MIRRORED_TEXT,
      salience: "detail",
      contentHash: SHARED_HASH,
      forgottenAt: forgotten ? RECORDED_AT : null,
      extractionVersion: "test",
    },
    select: { id: true },
  });
});

const mirrorInto = (operations: ReadonlyArray<MemoryRecordOperation>, to: Array<MemoryScope>) =>
  mirrorScopeOperations({ from: FROM_SCOPE, operations, organizationId: REINTERSECT_ORG_ID, to });

describe("mirrorScopeOperations", () => {
  it.effect(
    "copies an addition into every mirror scope and leaves another scope alone",
    () =>
      Effect.gen(function* () {
        const operations = yield* mirrorInto(
          [addition(FROM_SCOPE, MIRRORED_TEXT), addition(MEMBER_SCOPE, PRIVATE_TEXT)],
          [TO_SCOPE],
        );

        expect(operations).toHaveLength(3);
        expect(operations[2]).toMatchObject({
          operation: "add",
          memory: { scope: TO_SCOPE, text: MIRRORED_TEXT },
        });
        expect(operations.filter(({ memory }) => memory.text === PRIVATE_TEXT)).toHaveLength(1);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "points a superseding copy at the twin that carries the same content in the mirror scope",
    () =>
      Effect.gen(function* () {
        yield* seedCircleMemory({ id: TARGET_ID, teamId: ALL_HANDS_TEAM_ID });
        yield* seedCircleMemory({ id: TWIN_ID, teamId: FRENS_TEAM_ID });

        const operations = yield* mirrorInto([supersede(TARGET_ID, REPLACEMENT_TEXT)], [TO_SCOPE]);

        expect(operations).toHaveLength(2);
        expect(operations[1]).toMatchObject({
          operation: "supersede",
          supersedesId: TWIN_ID,
          memory: { scope: TO_SCOPE, text: REPLACEMENT_TEXT },
        });
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "turns a superseding copy with no current twin into an addition",
    () =>
      Effect.gen(function* () {
        yield* seedCircleMemory({ id: TARGET_ID, teamId: ALL_HANDS_TEAM_ID });
        yield* seedCircleMemory({ forgotten: true, id: STALE_TWIN_ID, teamId: FRENS_TEAM_ID });

        const operations = yield* mirrorInto([supersede(TARGET_ID, REPLACEMENT_TEXT)], [TO_SCOPE]);

        expect(operations).toHaveLength(2);
        expect(operations[1]).toStrictEqual(addition(TO_SCOPE, REPLACEMENT_TEXT));
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "returns the same operations when there is nothing to mirror into",
    () =>
      Effect.gen(function* () {
        const operations = [addition(FROM_SCOPE, MIRRORED_TEXT)];

        expect(yield* mirrorInto(operations, [])).toStrictEqual(operations);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );
});

import type { AgentMemoryEntityType } from "@reintersect/database/generatedClient";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { scopeKey } from "@reintersect/agent-memory";
import { normalizeEntityName } from "@reintersect/agent-memory/schema";
import { ALL_HANDS_TEAM_ID, PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect, Option } from "effect";
import { seedConversation } from "#circleChat/proactive/testFixtures";
import { ACCESS_TEST_TIMEOUT } from "#stories/access/testFixtures";
import { loadUnitEntityKeys, STORY_UNIT_ENTITY_TYPES, unitKeysOf } from "./featureKeys.ts";

const WORKSPACE_SCOPE_KEY = scopeKey({ kind: "workspace", organizationId: REINTERSECT_ORG_ID });

const OBSERVED_AT = new Date("2026-10-20T09:00:00.000Z");

interface RememberedEntity {
  readonly name: string;
  readonly type: AgentMemoryEntityType;
}

interface RememberOptions {
  readonly postId: string;
  readonly entities: ReadonlyArray<RememberedEntity>;
}

const remember = Effect.fn("test.featureKeys.remember")(function* ({
  postId,
  entities,
}: RememberOptions) {
  const db = yield* PrismaService;

  const id = createId();

  yield* db.agentMemory.create({
    data: {
      id,
      organizationId: REINTERSECT_ORG_ID,
      scopeKind: "workspace",
      scopeKey: WORKSPACE_SCOPE_KEY,
      kind: "knowledge",
      text: "The customer asked for single sign-on before the pilot.",
      contentHash: id,
      entities: {
        create: Array.map(entities, ({ name, type }) => ({
          organizationId: REINTERSECT_ORG_ID,
          scopeKey: WORKSPACE_SCOPE_KEY,
          name,
          normalizedName: normalizeEntityName(name),
          type,
        })),
      },
      provenance: {
        create: [
          { sourceKind: "post", sourceKey: `post:${postId}`, postId, observedAt: OBSERVED_AT },
        ],
      },
    },
  });
});

describe("loadUnitEntityKeys", () => {
  it.effect(
    "keys a unit by the organisations it names, never by the workspace's own name or by people",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const postId = yield* seedConversation(ALL_HANDS_TEAM_ID);
        const workspace = yield* db.organization.findUniqueOrThrow({
          where: { id: REINTERSECT_ORG_ID },
          select: { name: true },
        });

        yield* remember({
          postId,
          entities: [
            { name: "Hexclave", type: "organisation" },
            { name: workspace.name, type: "organisation" },
            { name: "Pilot rollout", type: "project" },
            { name: "Konsti", type: "person" },
          ],
        });

        const keys = yield* loadUnitEntityKeys({
          organizationId: REINTERSECT_ORG_ID,
          where: { postId: { in: [postId] } },
          sourceOf: (row) => Option.fromNullable(row.postId),
        });

        expect(STORY_UNIT_ENTITY_TYPES).toContain("organisation");
        expect(unitKeysOf(keys, postId)).toStrictEqual([
          "organisation:hexclave",
          "project:pilot rollout",
        ]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ACCESS_TEST_TIMEOUT,
  );
});

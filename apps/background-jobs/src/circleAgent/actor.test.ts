import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { CIRCLE_AGENT_ACTOR_ID, CIRCLE_AGENT_DISPLAY_NAME } from "@reintersect/effect/schema";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect } from "effect";
import { ensureAgentActor } from "./actor";

describe("ensureAgentActor", () => {
  it.effect(
    "creates the single agent actor once and leaves it unchanged on repeat",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const created = yield* ensureAgentActor;
        const repeated = yield* ensureAgentActor;
        const actors = yield* db.actor.findMany({ where: { kind: "agent" } });

        expect(created).toMatchObject({
          id: CIRCLE_AGENT_ACTOR_ID,
          kind: "agent",
          displayName: CIRCLE_AGENT_DISPLAY_NAME,
          avatarUrl: null,
          memberId: null,
          appStreamId: null,
          personaKey: null,
        });
        expect(repeated).toEqual(created);
        expect(actors).toEqual([created]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: false }))),
    { timeout: 30_000 },
  );
});

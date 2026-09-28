import { PrismaService } from "@reintersect/database";
import { CIRCLE_AGENT_ACTOR_ID, CIRCLE_AGENT_DISPLAY_NAME } from "@reintersect/effect/schema";
import { Effect } from "effect";

export const ensureAgentActor = Effect.gen(function* () {
  const db = yield* PrismaService;

  return yield* db.actor.upsert({
    where: { id: CIRCLE_AGENT_ACTOR_ID },
    create: {
      id: CIRCLE_AGENT_ACTOR_ID,
      kind: "agent",
      displayName: CIRCLE_AGENT_DISPLAY_NAME,
      avatarUrl: null,
      memberId: null,
      appStreamId: null,
      personaKey: null,
    },
    update: {},
  });
}).pipe(Effect.withSpan("circleAgent.ensureAgentActor"));

import { describe, expect, it } from "@effect/vitest";
import { ALL_HANDS_TEAM_ID, PrismaService } from "@reintersect/database";
import { PosthogTest } from "@reintersect/effect/test/posthog";
import { NotAllowedException } from "@reintersect/zero/effect/errors";
import { Effect, Equal, Exit } from "effect";
import {
  AUSTIN_CTX,
  BRUNO_CTX,
  createServerTestLayer,
  FABIA_CTX,
  MockConfigProvider,
  runMutator,
} from "#__test__/index";
import { teamServerMutators } from "#mutations/server/team";

const levelEvents = Effect.gen(function* () {
  const posthog = yield* PosthogTest;

  const captured = yield* posthog.getCapturedEvents;

  return captured
    .filter(({ event }) => event === "circle_agent_level_changed")
    .map(({ properties }) => properties);
});

const setAllHandsLevel = (
  ctx: typeof BRUNO_CTX,
  level: "mentions" | "low" | "medium" | "high" | null,
) =>
  runMutator(teamServerMutators.setCircleAgentLevel, {
    args: { teamId: ALL_HANDS_TEAM_ID, level },
    ctx,
  });

describe("[zero.server] team.setCircleAgentLevel", () => {
  it.effect(
    "captures each change, reports a reset as the private circle's default, and skips an unchanged level",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* setAllHandsLevel(AUSTIN_CTX, "high");
        yield* setAllHandsLevel(BRUNO_CTX, "high");
        yield* setAllHandsLevel(BRUNO_CTX, null);

        const team = yield* db.team.findUniqueOrThrow({
          where: { id: ALL_HANDS_TEAM_ID },
          select: { visibility: true, agentLevel: true },
        });

        expect(team).toStrictEqual({ visibility: "private", agentLevel: null });
        expect(yield* levelEvents).toMatchObject([
          { level: "high", previous_level: null },
          { level: "low", previous_level: "high" },
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "captures nothing when a member who isn't a circle admin is refused",
    Effect.fn(
      function* () {
        const result = yield* setAllHandsLevel(FABIA_CTX, "high").pipe(Effect.exit);

        expect(
          Equal.equals(
            result,
            Exit.fail(
              new NotAllowedException({
                message: "Only circle admins can change how Reintersect joins in here",
              }),
            ),
          ),
        ).toBe(true);
        expect(yield* levelEvents).toStrictEqual([]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

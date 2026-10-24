import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { ALL_HANDS_TEAM_ID, PrismaService } from "@reintersect/database";
import { Effect, Exit } from "effect";
import {
  AUSTIN_CTX,
  BRUNO_CTX,
  createAllDbsLayer,
  FABIA_CTX,
  rowCtid,
  runMutator,
  runTransaction,
} from "#__test__/index";
import { NotAllowedException } from "#effect/errors";
import { teamClientMutators } from "#mutations/team";

const SHARED_CIRCLE_REFUSAL = new NotAllowedException({
  message: "Reintersect only answers mentions in shared and external circles",
});

const setAllHandsLevel = (
  ctx: typeof BRUNO_CTX,
  level: "mentions" | "low" | "medium" | "high" | null,
) =>
  runMutator(teamClientMutators.setCircleAgentLevel, {
    args: { teamId: ALL_HANDS_TEAM_ID, level },
    ctx,
  }).pipe(Effect.exit);

const pickAllHandsLevel = (
  ctx: typeof BRUNO_CTX,
  level: "mentions" | "low" | "medium" | "high" | null,
) =>
  runTransaction(
    teamClientMutators.setCircleAgentLevel.effect({
      args: { teamId: ALL_HANDS_TEAM_ID, level },
      ctx,
    }),
  );

const allHandsLevel = Effect.flatMap(PrismaService, (db) =>
  db.team.findUniqueOrThrow({ where: { id: ALL_HANDS_TEAM_ID }, select: { agentLevel: true } }),
).pipe(Effect.map(({ agentLevel }) => agentLevel));

describe("[zero.client] team.setCircleAgentLevel", () => {
  it.effect(
    "lets a circle admin pick a level and go back to the default",
    Effect.fn(
      function* () {
        const picked = yield* pickAllHandsLevel(AUSTIN_CTX, "high");

        expect(picked).toStrictEqual({
          teamId: ALL_HANDS_TEAM_ID,
          level: "high",
          previousLevel: null,
        });
        expect(yield* allHandsLevel).toBe("high");

        const reset = yield* pickAllHandsLevel(BRUNO_CTX, null);

        expect(reset).toStrictEqual({
          teamId: ALL_HANDS_TEAM_ID,
          level: null,
          previousLevel: "high",
        });
        expect(yield* allHandsLevel).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "writes nothing when the level is unchanged",
    Effect.fn(
      function* () {
        yield* setAllHandsLevel(BRUNO_CTX, "low");

        const before = yield* rowCtid("Team", ALL_HANDS_TEAM_ID);
        const result = yield* pickAllHandsLevel(BRUNO_CTX, "low");

        expect(result).toStrictEqual({
          teamId: ALL_HANDS_TEAM_ID,
          level: "low",
          previousLevel: "low",
        });
        expect(yield* rowCtid("Team", ALL_HANDS_TEAM_ID)).toBe(before);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses a member who isn't a circle admin",
    Effect.fn(
      function* () {
        const result = yield* setAllHandsLevel(FABIA_CTX, "high");

        expect(result).toStrictEqual(
          Exit.fail(
            new NotAllowedException({
              message: "Only circle admins can change how Reintersect joins in here",
            }),
          ),
        );
        expect(yield* allHandsLevel).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses an external circle",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* db.team.update({ where: { id: ALL_HANDS_TEAM_ID }, data: { external: true } });

        expect(yield* setAllHandsLevel(BRUNO_CTX, "high")).toStrictEqual(
          Exit.fail(SHARED_CIRCLE_REFUSAL),
        );
        expect(yield* allHandsLevel).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses a circle connected to another workspace",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const connection = yield* db.teamConnection.create({
          data: { status: "active", secret: { create: { linkNonce: createId() } } },
        });

        yield* db.teamConnectionPeer.create({
          data: {
            connectionId: connection.id,
            kind: "reintersect",
            role: "peer",
            status: "active",
            teamId: ALL_HANDS_TEAM_ID,
            displayName: "Acme",
          },
        });

        expect(yield* setAllHandsLevel(BRUNO_CTX, "high")).toStrictEqual(
          Exit.fail(SHARED_CIRCLE_REFUSAL),
        );
        expect(yield* allHandsLevel).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

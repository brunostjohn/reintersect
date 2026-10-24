import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Layer, Option, Ref } from "effect";
import { MemoryFeatureGateOverride } from "#memory/flag";
import { runTriggeredDmAgentTurn } from "./turn.ts";
import { dmAgentVideoReadySourceKey } from "./videoWaitTypes.ts";

const SOURCE_KEY = dmAgentVideoReadySourceKey({ turnId: "dm-turn-1", assetId: "asset-video" });

const TRIGGER = {
  sourceKey: SOURCE_KEY,
  messageId: "dm-source",
  comeBack: Option.some("The video (asset id asset-video) that you were waiting for is ready."),
};

const SOURCE_MESSAGE = {
  id: "dm-source",
  kind: "message",
  fromMemberId: "member-ada",
  toMemberId: "member-bo",
  fromMember: { organizationId: "org-1", userId: "user-ada" },
};

type ClaimTurn = (trigger: typeof TRIGGER) => Effect.Effect<string, unknown, PrismaService>;

const claimTurn = runTriggeredDmAgentTurn as unknown as ClaimTurn;

interface FixtureOptions {
  readonly message: typeof SOURCE_MESSAGE | null;
}

const fixture = Effect.fn("test.dmTurnFixture")(function* ({ message }: FixtureOptions) {
  const upserts = yield* Ref.make(Array.empty<unknown>());
  const updates = yield* Ref.make(Array.empty<unknown>());

  const layer = Layer.succeed(PrismaService, {
    memberChatMessage: { findUnique: () => Effect.succeed(message) },
    dmAgentTurn: {
      upsert: (args: unknown) =>
        Ref.update(upserts, Array.append(args)).pipe(
          Effect.as({
            id: "dm-turn-come-back",
            status: "completed",
            agentMessageId: "agent-message",
            runConversationId: "run-conversation",
            plan: null,
          }),
        ),
      update: (args: unknown) => Ref.update(updates, Array.append(args)),
    },
  } as never);

  return { layer, upserts, updates };
});

const run = (layer: Layer.Layer<PrismaService>) =>
  claimTurn(TRIGGER).pipe(Effect.provide(layer), Effect.locally(MemoryFeatureGateOverride, true));

describe("runTriggeredDmAgentTurn", () => {
  it.effect("claims the come back turn by its own key on the original request", () =>
    Effect.gen(function* () {
      const test = yield* fixture({ message: SOURCE_MESSAGE });

      yield* run(test.layer);

      expect(yield* Ref.get(test.upserts)).toMatchObject([
        {
          where: { sourceKey: SOURCE_KEY },
          create: {
            sourceKey: SOURCE_KEY,
            organizationId: "org-1",
            sourceMessageId: "dm-source",
            fromMemberId: "member-ada",
            toMemberId: "member-bo",
            status: "pending",
          },
        },
      ]);
    }),
  );

  it.effect("runs at most one come back per turn and video", () =>
    Effect.gen(function* () {
      const test = yield* fixture({ message: SOURCE_MESSAGE });

      const outcome = yield* run(test.layer);

      expect(outcome).toBe("skipped");
      expect(yield* Ref.get(test.updates)).toStrictEqual([]);
    }),
  );

  it.effect("starts no turn when the original request was deleted", () =>
    Effect.gen(function* () {
      const test = yield* fixture({ message: null });

      const outcome = yield* run(test.layer);

      expect(outcome).toBe("skipped");
      expect(yield* Ref.get(test.upserts)).toStrictEqual([]);
    }),
  );
});

import { describe, expect, it } from "@effect/vitest";
import { AUSTIN_MEMBER_ID, REINTERSECT_ORG_ID } from "@reintersect/database";
import { TypeSafeOverloadedCause, TypeSafeRequestError } from "@reintersect/effect/errors";
import { Array, Clock, Effect, HashSet, Layer, Option, Ref } from "effect";
import { seedChat, seedCircle, withConfig } from "#circleChat/proactive/detectFixtures";
import { jevCallAllowed } from "#circleChat/proactive/spend";
import { circleScope } from "#circleChat/testFixtures";
import { askJevAboutConversation, checkConversation } from "./jev.ts";
import { loadConversationContext } from "./load.ts";
import { ambientJevState } from "./state.ts";
import {
  AMBIENT_TEST_TIMEOUT,
  AmbientJevStates,
  ambientTestLayer,
  jevAnswers,
} from "./testFixtures.ts";

const overloaded = new TypeSafeRequestError({
  message: "overloaded",
  cause: new TypeSafeOverloadedCause(),
});

const overloadedOnceLayer = Layer.unwrapEffect(
  Effect.map(Ref.make(0), (asked) =>
    ambientTestLayer(() =>
      Ref.getAndUpdate(asked, (count) => count + 1).pipe(
        Effect.flatMap((attempt) =>
          attempt === 0 ? Effect.fail(overloaded) : Effect.succeed(jevAnswers({ ask: 0.9 })),
        ),
      ),
    ),
  ),
);

const allowedUnder = (cap: number) =>
  jevCallAllowed(REINTERSECT_ORG_ID).pipe(
    withConfig([["AMBIENT_JEV_DAILY_CALLS_CAP", String(cap)]]),
  );

const seedQuestion = Effect.gen(function* () {
  const nowMs = yield* Clock.currentTimeMillis;
  const teamId = yield* seedCircle({ visibility: "public", agentLevel: "high" });
  const { postId, messageIds } = yield* seedChat({
    teamId,
    title: "Deploys",
    lines: [
      { authorId: AUSTIN_MEMBER_ID, text: "How do I roll back a deploy?", at: new Date(nowMs) },
    ],
  });
  const anchorId = Array.headNonEmpty(messageIds);

  return {
    teamId,
    conversation: {
      postId,
      messageIds: HashSet.make(anchorId),
      anchor: {
        id: anchorId,
        postId,
        authorMemberId: Option.some(AUSTIN_MEMBER_ID),
        atMs: nowMs,
      },
    },
  };
});

describe("checkConversation", () => {
  it.live(
    "counts every Jev attempt, retries included, toward the workspace's daily calls",
    () =>
      Effect.gen(function* () {
        const states = yield* AmbientJevStates;

        const { teamId, conversation } = yield* seedQuestion;
        const check = yield* checkConversation({
          scope: circleScope({ teamId, organizationId: REINTERSECT_ORG_ID, visibility: "public" }),
          conversation,
          instructions: [],
          model: "jev-test",
        });

        expect(check._tag).toBe("Answered");
        expect(yield* Ref.get(states)).toHaveLength(2);
        expect(yield* allowedUnder(2)).toBe(false);
        expect(yield* allowedUnder(3)).toBe(true);
      }).pipe(Effect.provide(overloadedOnceLayer)),
    AMBIENT_TEST_TIMEOUT,
  );
});

describe("askJevAboutConversation", () => {
  it.live(
    "leaves the daily counter alone, as the eval expects",
    () =>
      Effect.gen(function* () {
        const states = yield* AmbientJevStates;

        const { conversation } = yield* seedQuestion;
        const context = yield* loadConversationContext(conversation.postId);
        const verdict = yield* askJevAboutConversation({
          state: ambientJevState({ context, fresh: conversation.messageIds, instructions: [] }),
          model: "jev-test",
        });

        expect(verdict.answers.ask).toBe(0.9);
        expect(yield* Ref.get(states)).toHaveLength(2);
        expect(yield* allowedUnder(1)).toBe(true);
      }).pipe(Effect.provide(overloadedOnceLayer)),
    AMBIENT_TEST_TIMEOUT,
  );
});

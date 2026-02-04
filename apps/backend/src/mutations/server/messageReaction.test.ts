import { Effect, Exit } from "effect";
import { it, describe, expect } from "@effect/vitest";
import {
  BRUNO_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
} from "@reintersect/database";

import { createAllDbsLayer, MockConfigProvider, runMutator } from "@/__test__";

import { messageReactionServerMutators } from "./messageReaction";
import { IdError } from "@/effectUtils";

describe("[zero.server] messageReaction.create", () => {
  it.effect(
    "should fail with invalid CUID for id",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        // Create a message to react to
        const message = yield* db.memberChatMessage.create({
          data: {
            fromMemberId: BRUNO_MEMBER_ID,
            toMemberId: FABIA_MEMBER_ID,
            content: { type: "doc", content: [] },
          },
        });

        const mutatorResult = yield* runMutator(messageReactionServerMutators.create, {
          args: {
            id: "not-a-valid-cuid",
            messageId: message.id,
            emoji: "👍",
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.fail(new IdError({ message: "Invalid ID" })));
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

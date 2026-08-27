import { TransactionService } from "@reintersect/effect/clientServices";
import { Effect, Option } from "effect";
import { builder } from "#builder";
import { NotAllowedException } from "#effect/errors";
import { ownedAgentConversationById } from "#helpers/index";

export const ownedConversationGuard = Effect.fn("ai.helpers.ownedConversationGuard")(
  function* (options: { conversationId: string; memberId: string }) {
    const tx = yield* TransactionService;

    yield* tx
      .run(
        ownedAgentConversationById(
          { memberId: options.memberId },
          options.conversationId,
        )(builder.memberAgentConversation).one(),
      )
      .pipe(
        Effect.andThen(Option.fromNullable),
        Effect.mapError(
          () =>
            new NotAllowedException({
              message: "Only the owner can manage sharing for this conversation.",
            }),
        ),
      );
  },
);

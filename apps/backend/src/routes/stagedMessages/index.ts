import { HttpApiBuilder } from "@effect/platform";
import { Effect, Layer } from "effect";
import { Api } from "#api";
import { CurrentPaid, PaidMiddlewareLive } from "#middleware/index";
import { dropStagedMessage } from "./drop";
import { markStagedMessageFailed } from "./markFailed";
import { publishStagedMessage } from "./publish";

export const StagedMessagesApiLive = HttpApiBuilder.group(Api, "StagedMessages", (handlers) =>
  handlers
    .handle(
      "publishStagedMessage",
      Effect.fn("stagedMessages.route.publish")(function* ({ path: { messageId }, payload }) {
        const { member, org, user } = yield* CurrentPaid;

        return yield* publishStagedMessage({
          ctx: { memberId: member.id, orgId: org.id, userId: user.id },
          messageId,
          payload,
        });
      }),
    )
    .handle(
      "dropStagedMessage",
      Effect.fn("stagedMessages.route.drop")(function* ({ path: { messageId } }) {
        const { member, org, user } = yield* CurrentPaid;

        return yield* dropStagedMessage({
          ctx: { memberId: member.id, orgId: org.id, userId: user.id },
          messageId,
        });
      }),
    )
    .handle(
      "markStagedMessageFailed",
      Effect.fn("stagedMessages.route.markFailed")(function* ({ path: { messageId }, payload }) {
        const { member, org, user } = yield* CurrentPaid;

        return yield* markStagedMessageFailed({
          ctx: { memberId: member.id, orgId: org.id, userId: user.id },
          messageId,
          payload,
        });
      }),
    ),
).pipe(Layer.provide(PaidMiddlewareLive));

import { assertCuid, isValidTiptapContent } from "@reintersect/effect/utils";
import { Effect, Schema } from "effect";
import { messageClientMutators } from "@/mutations/client/message";
import { defineServerEffectMutator } from "@/zero/effect/server";
import { associateUploads } from "@/zero/helpers";

export const messageServerMutators = {
  create: defineServerEffectMutator(
    Schema.Struct({
      content: Schema.Any,
      toMemberId: Schema.String,
      id: Schema.String,
    }),
    Effect.fn("message.create.server")(function* ({
      args: { content, toMemberId, id },
      ctx: { memberId, ...restCtx },
    }) {
      yield* assertCuid(id);

      yield* isValidTiptapContent(content);

      yield* messageClientMutators.create.effect({
        args: { content, toMemberId, id },
        ctx: { memberId, ...restCtx },
      });

      yield* associateUploads(memberId, "Message", id, content);
    }),
  ),
};

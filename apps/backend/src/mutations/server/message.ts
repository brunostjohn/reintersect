import { Cuid2Schema } from "@reintersect/effect/schema";
import { isValidTiptapContent } from "@reintersect/effect/utils";
import { Effect, Schema } from "effect";
import { messageClientMutators } from "@/mutations/client/message";
import { defineServerEffectMutator } from "@/zero/effect/server";
import { associateUploads, deleteAssociatedUploads, reassociateUploads } from "@/zero/helpers";

export const messageServerMutators = {
  create: defineServerEffectMutator(
    Schema.Struct({
      content: Schema.Any,
      toMemberId: Schema.String,
      id: Cuid2Schema,
    }),
    Effect.fn("message.create.server")(function* ({
      args: { content, toMemberId, id },
      ctx: { memberId, ...restCtx },
    }) {
      yield* isValidTiptapContent(content);

      yield* messageClientMutators.create.effect({
        args: { content, toMemberId, id },
        ctx: { memberId, ...restCtx },
      });

      yield* associateUploads(memberId, "Message", id, content);
    }),
  ),

  edit: defineServerEffectMutator(
    Schema.Struct({
      id: Cuid2Schema,
      content: Schema.Any,
    }),
    Effect.fn("message.edit.server")(function* ({
      args: { id, content },
      ctx: { memberId, ...restCtx },
    }) {
      yield* isValidTiptapContent(content);

      yield* messageClientMutators.edit.effect({
        args: { id, content },
        ctx: { memberId, ...restCtx },
      });

      yield* reassociateUploads(memberId, "Message", id, content);
    }),
  ),

  delete: defineServerEffectMutator(
    Schema.Struct({
      id: Cuid2Schema,
    }),
    Effect.fn("message.delete.server")(function* ({ args: { id }, ctx: { memberId, ...restCtx } }) {
      yield* messageClientMutators.delete.effect({
        args: { id },
        ctx: { memberId, ...restCtx },
      });

      yield* deleteAssociatedUploads("Message", id);
    }),
  ),
};

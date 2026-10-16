import type { ReintersectAppStreamEventSchema } from "@reintersect/api/apps";
import type { AppClientContext } from "#client/types";
import type { ReintersectReplyContent } from "./operationTypes";
import { Effect, Option } from "effect";
import { appRequest } from "#client/request";
import { prepareStreamDocument } from "./streamPayload";

export interface AppStreamPersona {
  readonly name?: string;
  readonly avatarUrl?: string;
}

interface AppStreamEventFields {
  readonly circleId: string;
  readonly title?: string;
  readonly threadKey?: string;
  readonly persona?: AppStreamPersona;
  readonly idempotencyKey?: string;
}

export type AppStreamEventInput = AppStreamEventFields &
  (
    | { readonly content: ReintersectReplyContent; readonly markdown?: never }
    | { readonly markdown: string; readonly content?: never }
  );

export type AppStreamEvent = typeof ReintersectAppStreamEventSchema.Type;

export const sendAppStreamEvent = (context: AppClientContext) =>
  Effect.fn("ReintersectAppClient.streams.sendEvent")(function* (input: AppStreamEventInput) {
    const content = yield* Effect.transposeMapOption(Option.fromNullable(input.content), (value) =>
      prepareStreamDocument(value, context.family),
    );

    return yield* appRequest(context, {
      group: "streams",
      operation: "streams.sendEvent",
      send: (client) =>
        client.sendEvent({
          payload: {
            circleId: input.circleId,
            title: input.title,
            threadKey: input.threadKey,
            content: Option.getOrUndefined(content),
            markdown: input.markdown,
            persona: input.persona,
            idempotencyKey: input.idempotencyKey,
          },
        }),
    });
  });

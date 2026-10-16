import { HttpApiEndpoint, HttpApiGroup } from "@effect/platform";
import { Duration, Schema } from "effect";
import { reintersectApiStrictAnnotations } from "#schemas/strict";
import {
  ReintersectAppInvocationsRespondError,
  ReintersectAppInvocationsUpdateError,
} from "./installErrorUnions";
import { ReintersectAppInvocationAnswerSchema } from "./interactiveResults";
import { ReintersectAppInstallMiddleware } from "./server";

export const REINTERSECT_APP_INVOCATION_UPDATE_INTERVAL = Duration.millis(250);

export const REINTERSECT_APP_INVOCATION_UPDATE_WINDOW = Duration.minutes(15);

export const REINTERSECT_APP_INVOCATION_UPDATE_MAX_AGE = Duration.hours(2);

const InteractionTokenSchema = Schema.String.pipe(Schema.minLength(1), Schema.maxLength(512));

export const ReintersectAppRespondToInvocationPayloadSchema = Schema.Struct({
  interactionToken: InteractionTokenSchema,
  answer: ReintersectAppInvocationAnswerSchema,
}).annotations(reintersectApiStrictAnnotations);

export const ReintersectAppInvocationRespondedSchema = Schema.Struct({
  invocationId: Schema.String,
});

export const ReintersectAppUpdateInvocationPayloadSchema = Schema.Struct({
  interactionToken: InteractionTokenSchema,
  answer: ReintersectAppInvocationAnswerSchema,
  final: Schema.optional(Schema.Boolean),
}).annotations(reintersectApiStrictAnnotations);

export const ReintersectAppInvocationUpdatedSchema = Schema.Struct({
  invocationId: Schema.String,
  final: Schema.Boolean,
});

export const ReintersectAppInvocationsApi = HttpApiGroup.make("invocations")
  .add(
    HttpApiEndpoint.post("respond", "/v0/invocations/respond")
      .setPayload(ReintersectAppRespondToInvocationPayloadSchema)
      .addSuccess(ReintersectAppInvocationRespondedSchema)
      .addError(ReintersectAppInvocationsRespondError)
      .middleware(ReintersectAppInstallMiddleware),
  )
  .add(
    HttpApiEndpoint.post("update", "/v0/invocations/update")
      .setPayload(ReintersectAppUpdateInvocationPayloadSchema)
      .addSuccess(ReintersectAppInvocationUpdatedSchema)
      .addError(ReintersectAppInvocationsUpdateError)
      .middleware(ReintersectAppInstallMiddleware),
  );

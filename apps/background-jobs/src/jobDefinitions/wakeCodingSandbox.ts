import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const WakeCodingSandboxPayload = Schema.Struct({
  conversationId: Schema.String,
  memberId: Schema.String,
  orgId: Schema.String,
  userId: Schema.String,
});

export const WakeCodingSandboxDefinition = defineJob({
  id: "wake-coding-sandbox",
  payload: WakeCodingSandboxPayload,
});

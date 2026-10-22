import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const CallMoveSchema = Schema.Struct({
  movedByMemberId: Schema.String,
  previousScheduledForMs: Schema.Number,
  scheduleSequence: Schema.Number,
});

export const SendCallInviteEmailDefinition = defineJob({
  id: "send-call-invite-email",
  payload: Schema.Struct({
    callInviteId: Schema.String,
    kind: Schema.Literal("invite", "cancel", "moved"),
    move: Schema.optional(CallMoveSchema),
  }),
});

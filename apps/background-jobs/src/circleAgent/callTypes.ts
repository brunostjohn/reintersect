import type { CreateCallArgsSchema } from "@reintersect/zero/mutations";
import type { Effect } from "effect";
import type { AgentWriteAccessLostError, AgentWriteMember, AgentWriteTurn } from "./writeTypes";
import { Context, Schema } from "effect";

export const StagedCallSchema = Schema.Struct({
  callId: Schema.String,
  title: Schema.NullOr(Schema.String),
  scheduledFor: Schema.Number,
  durationMinutes: Schema.Number,
  timeZone: Schema.String,
  invitees: Schema.Array(Schema.Struct({ participantId: Schema.String, memberId: Schema.String })),
  inviteEmails: Schema.Array(Schema.String),
});

export type StagedCall = typeof StagedCallSchema.Type;

export interface CircleCallRoster {
  readonly memberId: string;
  readonly name: string;
  readonly firstName: string | null;
}

export interface ScheduleCircleCallOptions {
  readonly turn: Pick<AgentWriteTurn, "postId">;
  readonly member: AgentWriteMember;
  readonly circle: { readonly id: string; readonly slug: string };
  readonly call: StagedCall;
}

export class ScheduleCallRefusedError extends Schema.TaggedError<ScheduleCallRefusedError>()(
  "ScheduleCallRefusedError",
  { guidance: Schema.String, message: Schema.String },
) {}

export class AgentCallNotScheduledError extends Schema.TaggedError<AgentCallNotScheduledError>()(
  "AgentCallNotScheduledError",
  { postId: Schema.String, callId: Schema.String },
) {}

export interface CreateCallAsMemberOptions {
  readonly args: typeof CreateCallArgsSchema.Type;
  readonly member: AgentWriteMember;
}

export interface CircleAgentCallCreationService {
  readonly createCall: (
    options: CreateCallAsMemberOptions,
  ) => Effect.Effect<void, AgentCallNotScheduledError | AgentWriteAccessLostError>;
}

export class CircleAgentCallCreation extends Context.Tag(
  "@reintersect/background-jobs/CircleAgentCallCreation",
)<CircleAgentCallCreation, CircleAgentCallCreationService>() {}

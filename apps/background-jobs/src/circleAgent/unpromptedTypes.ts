import type { CircleAgentOutcome } from "@reintersect/database/generatedClient";
import type { CircleAgentTurnFailureReason } from "@reintersect/effect/services";
import type { AddJobError, GetQueueError } from "#exports/errors/index";
import { type CircleAgentOrigin, CircleAgentOriginSchema } from "@reintersect/effect/schema";
import { Context, Data, type Effect, Option, Schema } from "effect";

export type UnpromptedOrigin = Exclude<CircleAgentOrigin, { readonly _tag: "Member" }>;

export const UNPROMPTED_BRIEF_MAX_CHARS = 4000;

export const UnpromptedDetectionSchema = Schema.Struct({
  verdict: Schema.Literal("scheduled"),
  brief: Schema.String.pipe(Schema.maxLength(UNPROMPTED_BRIEF_MAX_CHARS)),
  candidateMemberIds: Schema.Array(Schema.String),
  citations: Schema.Array(Schema.String),
});

export type UnpromptedDetection = typeof UnpromptedDetectionSchema.Type;

export type UnpromptedAnchor = Data.TaggedEnum<{
  Thread: { readonly postId: string; readonly anchorMessageId: Option.Option<string> };
  NewMessage: { readonly teamId: string };
  Overlap: {
    readonly homeTeamId: string;
    readonly homePostId: string;
    readonly otherTeamId: string;
    readonly otherPostId: string;
  };
}>;

export const UnpromptedAnchor = Data.taggedEnum<UnpromptedAnchor>();

export const UnpromptedAnchorSchema = Schema.Union(
  Schema.TaggedStruct("Thread", {
    postId: Schema.String,
    anchorMessageId: Schema.OptionFromNullOr(Schema.String),
  }),
  Schema.TaggedStruct("NewMessage", { teamId: Schema.String }),
  Schema.TaggedStruct("Overlap", {
    homeTeamId: Schema.String,
    homePostId: Schema.String,
    otherTeamId: Schema.String,
    otherPostId: Schema.String,
  }),
);

export const UnpromptedOriginSchema = CircleAgentOriginSchema.pipe(
  Schema.filter((origin): origin is UnpromptedOrigin => origin._tag !== "Member"),
);

export const CircleAgentUnpromptedTurnPayload = Schema.Struct({
  organizationId: Schema.String,
  circleId: Schema.String,
  sourceKey: Schema.String,
  anchor: UnpromptedAnchorSchema,
  origin: UnpromptedOriginSchema,
  connectionMemberId: Schema.OptionFromNullOr(Schema.String),
});

export type CircleAgentUnpromptedTurnPayload = typeof CircleAgentUnpromptedTurnPayload.Type;

export const CIRCLE_AGENT_UNPROMPTED_TURN_JOB_ID = "circle-agent-unprompted-turn";

export interface ScheduleUnpromptedTurnOptions {
  readonly organizationId: string;
  readonly circleId: string;
  readonly sourceKey: string;
  readonly anchor: UnpromptedAnchor;
  readonly origin: UnpromptedOrigin;
  readonly connectionMemberId: Option.Option<string>;
}

export type UnpromptedScheduleOutcome = "scheduled" | "duplicate" | "unavailable";

export class CircleAgentUnpromptedScheduling extends Context.Tag(
  "@reintersect/background-jobs/CircleAgentUnpromptedScheduling",
)<
  CircleAgentUnpromptedScheduling,
  {
    readonly schedule: (
      options: ScheduleUnpromptedTurnOptions,
    ) => Effect.Effect<UnpromptedScheduleOutcome, AddJobError | GetQueueError>;
  }
>() {}

export const unpromptedJobKey = ({
  origin,
  sourceKey,
}: Pick<ScheduleUnpromptedTurnOptions, "origin" | "sourceKey">) =>
  `circle-agent-${origin._tag.toLowerCase()}-${sourceKey}`;

export interface UnpromptedCommitted {
  readonly outcome: CircleAgentOutcome;
  readonly failureReason: Option.Option<CircleAgentTurnFailureReason>;
}

export const committed = (
  outcome: CircleAgentOutcome,
  failureReason = Option.none<CircleAgentTurnFailureReason>(),
) => ({ outcome, failureReason }) satisfies UnpromptedCommitted;

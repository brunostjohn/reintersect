import { Match, Schema } from "effect";

export const ConversationStatusEventSchema = Schema.Union(
  Schema.TaggedStruct("Run", {
    runId: Schema.String,
    state: Schema.Literal("started", "succeeded", "failed"),
  }),
  Schema.TaggedStruct("PullRequest", {
    reference: Schema.String,
    state: Schema.Literal("open", "merged", "closed"),
  }),
  Schema.TaggedStruct("Linear", {
    reference: Schema.String,
    state: Schema.Literal("in_progress", "done", "canceled"),
  }),
  Schema.TaggedStruct("DecisionPublished", { decisionId: Schema.String }),
  Schema.TaggedStruct("CallAgreedItem", {
    callId: Schema.String,
    itemId: Schema.String,
    statement: Schema.String,
  }),
  Schema.TaggedStruct("MemoAgreedItem", {
    memoId: Schema.String,
    itemId: Schema.String,
    statement: Schema.String,
  }),
  Schema.TaggedStruct("ExternalWaits", {}),
);

export type ConversationStatusEvent = typeof ConversationStatusEventSchema.Type;

export const STATUS_EVENT_JOB_OPTIONS = {
  attempts: 3,
  backoff: { type: "exponential", delay: 1000, jitter: 0.2 },
} as const;

export const ConversationStatusEventPayload = Schema.Struct({
  teamId: Schema.String,
  postId: Schema.String,
  event: ConversationStatusEventSchema,
  atMs: Schema.Number,
});

export type ConversationStatusEventPayload = typeof ConversationStatusEventPayload.Type;

export const statusEventId = (event: ConversationStatusEvent) =>
  Match.value(event).pipe(
    Match.tagsExhaustive({
      Run: ({ runId, state }) => `run-${runId}-${state}`,
      PullRequest: ({ reference, state }) => `pr-${reference}-${state}`,
      Linear: ({ reference, state }) => `linear-${reference}-${state}`,
      DecisionPublished: ({ decisionId }) => `decision-${decisionId}`,
      CallAgreedItem: ({ callId, itemId }) => `call-${callId}-${itemId}`,
      MemoAgreedItem: ({ memoId, itemId }) => `memo-${memoId}-${itemId}`,
      ExternalWaits: () => "external-waits",
    }),
  );

const canRepeat = (event: ConversationStatusEvent) =>
  event._tag === "PullRequest" || event._tag === "Linear" || event._tag === "ExternalWaits";

export type StatusEventKeyOptions = Pick<
  ConversationStatusEventPayload,
  "postId" | "event" | "atMs"
>;

export const statusEventKey = ({ postId, event, atMs }: StatusEventKeyOptions) =>
  canRepeat(event)
    ? `${postId}-${statusEventId(event)}-${atMs}`
    : `${postId}-${statusEventId(event)}`;

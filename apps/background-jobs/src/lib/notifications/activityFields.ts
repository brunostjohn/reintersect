import type { ActivityFacts } from "./types";
import { Option, pipe, Schema } from "effect";

const OptionalId = Schema.optional(Schema.NullOr(Schema.String));

export const ActivityDataFieldsSchema = Schema.Struct({
  postId: OptionalId,
  messageId: OptionalId,
  replyId: OptionalId,
  evidenceMessageId: OptionalId,
  firstReplyId: OptionalId,
  agreedMessageId: OptionalId,
  conversationId: OptionalId,
  toolCallId: OptionalId,
  callId: OptionalId,
  callMirrorId: OptionalId,
  appStreamId: OptionalId,
  integrationId: OptionalId,
  memoryId: OptionalId,
  promiseId: OptionalId,
  personPromiseId: OptionalId,
  moveRequestId: OptionalId,
  storyId: OptionalId,
  followUpId: OptionalId,
  followUpKind: OptionalId,
  partnerMemberId: OptionalId,
  senderMemberId: OptionalId,
  circleId: OptionalId,
  reason: OptionalId,
  outcome: OptionalId,
  postTitle: OptionalId,
  conversationTitle: OptionalId,
  appStreamName: OptionalId,
  overdue: Schema.optional(Schema.Boolean),
  actor: Schema.optional(Schema.NullOr(Schema.Struct({ id: Schema.String }))),
});

export type ActivityDataFields = typeof ActivityDataFieldsSchema.Type;

export const EMPTY_ACTIVITY_DATA_FIELDS: ActivityDataFields = {};

export const decodeActivityDataFields = (data: unknown) =>
  pipe(
    Schema.decodeUnknownOption(ActivityDataFieldsSchema)(data),
    Option.getOrElse(() => EMPTY_ACTIVITY_DATA_FIELDS),
  );

export const fieldOf = (value: string | null | undefined) => Option.fromNullable(value);

export const actorOf = (fields: ActivityDataFields) =>
  pipe(
    Option.fromNullable(fields.actor),
    Option.map(({ id }) => id),
    Option.getOrNull,
  );

export const EMPTY_ACTIVITY_FACTS: ActivityFacts = {
  postId: Option.none(),
  cardId: Option.none(),
  circleId: Option.none(),
  circleKind: Option.none(),
  title: Option.none(),
  titleByMachine: false,
  agentKind: Option.none(),
  participantIds: [],
  mutedMemberIds: [],
  turnStarterId: Option.none(),
  promiseDueNeedsYou: false,
};

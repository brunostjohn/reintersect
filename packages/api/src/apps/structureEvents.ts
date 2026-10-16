import { Schema } from "effect";
import {
  ReintersectCircleIdSchema,
  ReintersectConversationIdSchema,
  ReintersectMemberIdSchema,
  ReintersectReplyIdSchema,
} from "#schemas/primitives";
import { ReintersectAppEventTextSchema, ReintersectAppEventTitleSchema } from "./eventLimits";
import { openLiteral, ReintersectAppRevisionSchema } from "./primitives";

export const REINTERSECT_APP_MESSAGE_FILINGS = ["machine", "explicit", "corrected"] as const;

export const REINTERSECT_APP_CONVERSATION_PHASES = [
  "discussing",
  "waiting",
  "agreed",
  "decided",
  "doing",
  "done",
  "quiet",
] as const;

export const REINTERSECT_APP_CONVERSATION_FIELDS = [
  "title",
  "line",
  "status",
  "waitingOn",
] as const;

export const REINTERSECT_APP_CHANGE_SOURCES = ["machine", "person"] as const;

const changeSource = openLiteral(...REINTERSECT_APP_CHANGE_SOURCES);

export const ReintersectAppMessageFiledDataSchema = Schema.Struct({
  messageId: ReintersectReplyIdSchema,
  circleId: ReintersectCircleIdSchema,
  conversationId: Schema.NullOr(ReintersectConversationIdSchema),
  previousConversationId: Schema.NullOr(ReintersectConversationIdSchema),
  conversationTitle: Schema.NullOr(ReintersectAppEventTitleSchema),
  filing: openLiteral(...REINTERSECT_APP_MESSAGE_FILINGS),
});

export const ReintersectAppConversationWaitingOnSchema = Schema.Struct({
  memberId: ReintersectMemberIdSchema,
  name: ReintersectAppEventTitleSchema,
});

export const ReintersectAppConversationUpdatedDataSchema = Schema.Struct({
  conversationId: ReintersectConversationIdSchema,
  circleId: ReintersectCircleIdSchema,
  title: ReintersectAppEventTitleSchema,
  line: Schema.NullOr(ReintersectAppEventTitleSchema),
  status: Schema.Struct({
    phase: openLiteral(...REINTERSECT_APP_CONVERSATION_PHASES),
    label: Schema.NullOr(ReintersectAppEventTitleSchema),
  }),
  waitingOn: Schema.Array(ReintersectAppConversationWaitingOnSchema),
  changed: Schema.Array(openLiteral(...REINTERSECT_APP_CONVERSATION_FIELDS)),
  source: changeSource,
  revision: ReintersectAppRevisionSchema,
});

export const ReintersectAppConversationAgreedDataSchema = Schema.Struct({
  conversationId: ReintersectConversationIdSchema,
  circleId: ReintersectCircleIdSchema,
  statement: ReintersectAppEventTextSchema,
  sourceMessageIds: Schema.Array(ReintersectReplyIdSchema),
  source: changeSource,
  revision: ReintersectAppRevisionSchema,
});

import type {
  AppConversationAgreedPayload,
  AppConversationUpdatedPayload,
  AppMessageFiledPayload,
} from "#apps/events/schemas";
import type { KeyedAppEvent } from "#apps/events/types";
import type { CircleAgentTurnPayload } from "#circleAgent/turnRunTypes";
import type { CallTopicsPayload } from "#circleChat/callTopics/schema";
import type { ConversationStatusEventPayload } from "#circleChat/status/schema";
import type { AddJobError, GetQueueError } from "#exports/errors/index";
import { Context, type Effect } from "effect";

type Enqueue<Payload> = (payload: Payload) => Effect.Effect<void, AddJobError | GetQueueError>;

export class CircleChatScheduling extends Context.Tag(
  "@reintersect/background-jobs/CircleChatScheduling",
)<
  CircleChatScheduling,
  {
    readonly statusEvent: Enqueue<ConversationStatusEventPayload>;
    readonly callTopics: Enqueue<CallTopicsPayload>;
    readonly agentTurn: Enqueue<CircleAgentTurnPayload>;
    readonly appMessageFiled: Enqueue<KeyedAppEvent<AppMessageFiledPayload>>;
    readonly appConversationUpdated: Enqueue<AppConversationUpdatedPayload>;
    readonly appConversationAgreed: Enqueue<KeyedAppEvent<AppConversationAgreedPayload>>;
  }
>() {}

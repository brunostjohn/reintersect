import type {
  ReintersectAppBlockCreatedDataSchema,
  ReintersectAppBlockRemovedDataSchema,
  ReintersectAppCallRecapReadyDataSchema,
  ReintersectAppConversationAgreedDataSchema,
  ReintersectAppConversationUpdatedDataSchema,
  ReintersectAppDecisionDataSchema,
  ReintersectAppEventAuthorSchema,
  ReintersectAppEventType,
  ReintersectAppInstalledDataSchema,
  ReintersectAppMentionedDataSchema,
  ReintersectAppMessageFiledDataSchema,
  ReintersectAppPostCreatedDataSchema,
  ReintersectAppReconsentRequiredDataSchema,
  ReintersectAppReferenceOccurrenceDataSchema,
  ReintersectAppReplyCreatedDataSchema,
  ReintersectAppScope,
  ReintersectAppUninstalledDataSchema,
} from "@reintersect/api/apps";
import type { Schema } from "effect";

export type Scope = ReintersectAppScope;

export type EventName = ReintersectAppEventType;

interface EventEntry<S extends Scope, Payload> {
  readonly scope: S;
  readonly payload: Payload;
}

type Data<S extends Schema.Schema.Any> = Schema.Schema.Type<S>;

export interface EventCatalog {
  readonly "app.installed": EventEntry<never, Data<typeof ReintersectAppInstalledDataSchema>>;
  readonly "app.uninstalled": EventEntry<never, Data<typeof ReintersectAppUninstalledDataSchema>>;
  readonly "app.reconsentRequired": EventEntry<
    never,
    Data<typeof ReintersectAppReconsentRequiredDataSchema>
  >;
  readonly "block.created": EventEntry<never, Data<typeof ReintersectAppBlockCreatedDataSchema>>;
  readonly "block.removed": EventEntry<never, Data<typeof ReintersectAppBlockRemovedDataSchema>>;
  readonly "reference.created": EventEntry<
    "conversations:read",
    Data<typeof ReintersectAppReferenceOccurrenceDataSchema>
  >;
  readonly "reference.removed": EventEntry<
    "conversations:read",
    Data<typeof ReintersectAppReferenceOccurrenceDataSchema>
  >;
  readonly "decision.published": EventEntry<
    "decisions:read",
    Data<typeof ReintersectAppDecisionDataSchema>
  >;
  readonly "decision.updated": EventEntry<
    "decisions:read",
    Data<typeof ReintersectAppDecisionDataSchema>
  >;
  readonly "call.recapReady": EventEntry<
    "calls:read",
    Data<typeof ReintersectAppCallRecapReadyDataSchema>
  >;
  readonly "post.created": EventEntry<
    "conversations:read",
    Data<typeof ReintersectAppPostCreatedDataSchema>
  >;
  readonly "reply.created": EventEntry<
    "conversations:read",
    Data<typeof ReintersectAppReplyCreatedDataSchema>
  >;
  readonly "app.mentioned": EventEntry<
    "conversations:read",
    Data<typeof ReintersectAppMentionedDataSchema>
  >;
  readonly "message.filed": EventEntry<
    "conversations:read",
    Data<typeof ReintersectAppMessageFiledDataSchema>
  >;
  readonly "conversation.updated": EventEntry<
    "conversations:read",
    Data<typeof ReintersectAppConversationUpdatedDataSchema>
  >;
  readonly "conversation.agreed": EventEntry<
    "conversations:read",
    Data<typeof ReintersectAppConversationAgreedDataSchema>
  >;
}

export type EventScope<N extends EventName> = EventCatalog[N]["scope"];

export type EventPayload<N extends EventName> = EventCatalog[N]["payload"];

export interface MessageActionMessage {
  readonly id: string;
  readonly conversationId: string | null;
  readonly text: string;
  readonly author: Data<typeof ReintersectAppEventAuthorSchema>;
}

export interface DeliveryActor {
  readonly memberId: string;
  readonly name: string;
}

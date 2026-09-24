import type {
  AgentSessionEventWebhookPayload,
  AppUserNotificationWebhookPayloadWithNotification,
  AppUserTeamAccessChangedWebhookPayload,
  EntityWebhookPayloadWithAttachmentData,
  EntityWebhookPayloadWithAuditEntryData,
  EntityWebhookPayloadWithCommentData,
  EntityWebhookPayloadWithCustomerData,
  EntityWebhookPayloadWithCustomerNeedData,
  EntityWebhookPayloadWithCycleData,
  EntityWebhookPayloadWithDocumentData,
  EntityWebhookPayloadWithInitiativeData,
  EntityWebhookPayloadWithInitiativeUpdateData,
  EntityWebhookPayloadWithIssueData,
  EntityWebhookPayloadWithIssueLabelData,
  EntityWebhookPayloadWithProjectData,
  EntityWebhookPayloadWithProjectUpdateData,
  EntityWebhookPayloadWithReactionData,
  EntityWebhookPayloadWithUserData,
  IssueSlaWebhookPayload,
  LinearWebhookEventType,
  OAuthAppWebhookPayload,
} from "@linear/sdk/webhooks";
import { Schema } from "effect";
import {
  AgentSessionEvent,
  AttachmentEvent,
  AuditEntryEvent,
  CommentEvent,
  CustomerEvent,
  CustomerNeedEvent,
  CycleEvent,
  DocumentEvent,
  IgnoredEvent,
  InitiativeEvent,
  InitiativeUpdateEvent,
  IssueEvent,
  IssueLabelEvent,
  IssueSlaEvent,
  type MODELLED_LINEAR_EVENT_TYPES,
  NotificationEvent,
  OAuthAppEvent,
  ProjectEvent,
  ProjectUpdateEvent,
  ReactionEvent,
  TeamAccessChangedEvent,
  UserEvent,
} from "./events";

export * from "./actors";
export * from "./children";
export * from "./events";
export * from "./issues";
export * from "./notifications";
export * from "./projects";
export * from "./workspace";

export const ModelledWebhookPayload = Schema.Union(
  AttachmentEvent,
  AuditEntryEvent,
  CommentEvent,
  CustomerEvent,
  CustomerNeedEvent,
  CycleEvent,
  DocumentEvent,
  InitiativeEvent,
  InitiativeUpdateEvent,
  IssueEvent,
  IssueLabelEvent,
  ProjectEvent,
  ProjectUpdateEvent,
  ReactionEvent,
  UserEvent,
  IssueSlaEvent,
  OAuthAppEvent,
  NotificationEvent,
  TeamAccessChangedEvent,
  AgentSessionEvent,
);
export type ModelledWebhookPayload = Schema.Schema.Type<typeof ModelledWebhookPayload>;

export const WebhookPayload = Schema.Union(ModelledWebhookPayload, IgnoredEvent);
export type WebhookPayload = Schema.Schema.Type<typeof WebhookPayload>;

type Conforms<Actual, Expected> = Actual extends Expected
  ? true
  : { readonly mismatch: [Actual, Expected] };
type Decoded<S extends Schema.Schema.Any> = Schema.Schema.Type<S>;
type AllConform<Checks extends readonly true[]> = Checks;

export type ConformsToLinearSdk = AllConform<
  [
    Conforms<Decoded<typeof AttachmentEvent>, EntityWebhookPayloadWithAttachmentData>,
    Conforms<Decoded<typeof AuditEntryEvent>, EntityWebhookPayloadWithAuditEntryData>,
    Conforms<Decoded<typeof CommentEvent>, EntityWebhookPayloadWithCommentData>,
    Conforms<Decoded<typeof CustomerEvent>, EntityWebhookPayloadWithCustomerData>,
    Conforms<Decoded<typeof CustomerNeedEvent>, EntityWebhookPayloadWithCustomerNeedData>,
    Conforms<Decoded<typeof CycleEvent>, EntityWebhookPayloadWithCycleData>,
    Conforms<Decoded<typeof DocumentEvent>, EntityWebhookPayloadWithDocumentData>,
    Conforms<Decoded<typeof InitiativeEvent>, EntityWebhookPayloadWithInitiativeData>,
    Conforms<Decoded<typeof InitiativeUpdateEvent>, EntityWebhookPayloadWithInitiativeUpdateData>,
    Conforms<Decoded<typeof IssueEvent>, EntityWebhookPayloadWithIssueData>,
    Conforms<Decoded<typeof IssueLabelEvent>, EntityWebhookPayloadWithIssueLabelData>,
    Conforms<Decoded<typeof ProjectEvent>, EntityWebhookPayloadWithProjectData>,
    Conforms<Decoded<typeof ProjectUpdateEvent>, EntityWebhookPayloadWithProjectUpdateData>,
    Conforms<Decoded<typeof ReactionEvent>, EntityWebhookPayloadWithReactionData>,
    Conforms<Decoded<typeof UserEvent>, EntityWebhookPayloadWithUserData>,
    Conforms<Decoded<typeof IssueSlaEvent>, IssueSlaWebhookPayload>,
    Conforms<Decoded<typeof OAuthAppEvent>, OAuthAppWebhookPayload>,
    Conforms<Decoded<typeof NotificationEvent>, AppUserNotificationWebhookPayloadWithNotification>,
    Conforms<Decoded<typeof TeamAccessChangedEvent>, AppUserTeamAccessChangedWebhookPayload>,
    Conforms<Decoded<typeof AgentSessionEvent>, AgentSessionEventWebhookPayload>,
  ]
>;

type Covers<Ours, Theirs> = [Ours] extends [Theirs]
  ? [Theirs] extends [Ours]
    ? true
    : { readonly unmodelled: Exclude<Theirs, Ours> }
  : { readonly notAnEventType: Exclude<Ours, Theirs> };

export type CoversEveryLinearEventType = AllConform<
  [
    Covers<ModelledWebhookPayload["type"], LinearWebhookEventType>,
    Covers<(typeof MODELLED_LINEAR_EVENT_TYPES)[number], ModelledWebhookPayload["type"]>,
  ]
>;

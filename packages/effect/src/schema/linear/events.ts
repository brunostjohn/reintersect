import { Array, Schema } from "effect";
import { Actor } from "./actors";
import { CommentChild } from "./children";
import { Attachment, Comment, Issue, IssueLabel, Reaction } from "./issues";
import { Notification } from "./notifications";
import {
  Cycle,
  Document,
  Initiative,
  InitiativeUpdate,
  Project,
  ProjectLabel,
  ProjectUpdate,
  Release,
  ReleaseNote,
} from "./projects";
import {
  AgentActivity,
  AgentSession,
  AuditEntry,
  Customer,
  CustomerNeed,
  GuidanceRule,
  User,
} from "./workspace";

export const AgentSessionEventBase = Schema.Struct({
  action: Schema.String,
  agentActivity: Schema.optional(Schema.NullOr(AgentActivity)),
  agentSession: AgentSession,
  appUserId: Schema.String,
  createdAt: Schema.Date,
  guidance: Schema.optional(Schema.NullOr(Schema.mutable(Schema.Array(GuidanceRule)))),
  oauthClientId: Schema.String,
  organizationId: Schema.String,
  previousComments: Schema.optional(Schema.NullOr(Schema.mutable(Schema.Array(CommentChild)))),
  promptContext: Schema.optional(Schema.NullOr(Schema.String)),
  type: Schema.String,
  webhookId: Schema.String,
  webhookTimestamp: Schema.Number,
});

export const NotificationEventBase = Schema.Struct({
  action: Schema.String,
  appUserId: Schema.String,
  createdAt: Schema.Date,
  notification: Notification,
  oauthClientId: Schema.String,
  organizationId: Schema.String,
  type: Schema.String,
  webhookId: Schema.String,
  webhookTimestamp: Schema.Number,
});

export const TeamAccessChangedBase = Schema.Struct({
  action: Schema.String,
  addedTeamIds: Schema.mutable(Schema.Array(Schema.String)),
  appUserId: Schema.String,
  canAccessAllPublicTeams: Schema.Boolean,
  createdAt: Schema.Date,
  oauthClientId: Schema.String,
  organizationId: Schema.String,
  removedTeamIds: Schema.mutable(Schema.Array(Schema.String)),
  type: Schema.String,
  webhookId: Schema.String,
  webhookTimestamp: Schema.Number,
});

export const Data = Schema.Union(
  AgentActivity,
  AgentSession,
  Attachment,
  AuditEntry,
  Comment,
  CustomerNeed,
  Customer,
  Cycle,
  Document,
  InitiativeUpdate,
  Initiative,
  IssueLabel,
  Issue,
  ProjectLabel,
  ProjectUpdate,
  Project,
  Reaction,
  ReleaseNote,
  Release,
  User,
);

export const Envelope = Schema.Struct({
  action: Schema.String,
  actor: Schema.optional(Schema.NullOr(Actor)),
  createdAt: Schema.Date,
  data: Data,
  organizationId: Schema.String,
  type: Schema.String,
  updatedFrom: Schema.optional(Schema.NullOr(Schema.Unknown)),
  url: Schema.optional(Schema.NullOr(Schema.String)),
  webhookId: Schema.String,
  webhookTimestamp: Schema.Number,
});

export const AttachmentEvent = Schema.Struct({
  ...Envelope.fields,
  data: Attachment,
  type: Schema.Literal("Attachment"),
});

export const AuditEntryEvent = Schema.Struct({
  ...Envelope.fields,
  data: AuditEntry,
  type: Schema.Literal("AuditEntry"),
});

export const CommentEvent = Schema.Struct({
  ...Envelope.fields,
  data: Comment,
  type: Schema.Literal("Comment"),
});

export const CustomerEvent = Schema.Struct({
  ...Envelope.fields,
  data: Customer,
  type: Schema.Literal("Customer"),
});

export const CustomerNeedEvent = Schema.Struct({
  ...Envelope.fields,
  data: CustomerNeed,
  type: Schema.Literal("CustomerNeed"),
});

export const CycleEvent = Schema.Struct({
  ...Envelope.fields,
  data: Cycle,
  type: Schema.Literal("Cycle"),
});

export const DocumentEvent = Schema.Struct({
  ...Envelope.fields,
  data: Document,
  type: Schema.Literal("Document"),
});

export const InitiativeEvent = Schema.Struct({
  ...Envelope.fields,
  data: Initiative,
  type: Schema.Literal("Initiative"),
});

export const InitiativeUpdateEvent = Schema.Struct({
  ...Envelope.fields,
  data: InitiativeUpdate,
  type: Schema.Literal("InitiativeUpdate"),
});

export const IssueEvent = Schema.Struct({
  ...Envelope.fields,
  data: Issue,
  type: Schema.Literal("Issue"),
});

export const IssueLabelEvent = Schema.Struct({
  ...Envelope.fields,
  data: IssueLabel,
  type: Schema.Literal("IssueLabel"),
});

export const ProjectEvent = Schema.Struct({
  ...Envelope.fields,
  data: Project,
  type: Schema.Literal("Project"),
});

export const ProjectUpdateEvent = Schema.Struct({
  ...Envelope.fields,
  data: ProjectUpdate,
  type: Schema.Literal("ProjectUpdate"),
});

export const ReactionEvent = Schema.Struct({
  ...Envelope.fields,
  data: Reaction,
  type: Schema.Literal("Reaction"),
});

export const UserEvent = Schema.Struct({
  ...Envelope.fields,
  data: User,
  type: Schema.Literal("User"),
});

export const EntityEvent = Schema.Union(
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
);

export const IssueSlaBase = Schema.Struct({
  action: Schema.String,
  createdAt: Schema.Date,
  issueData: Issue,
  organizationId: Schema.String,
  type: Schema.String,
  url: Schema.optional(Schema.NullOr(Schema.String)),
  webhookId: Schema.String,
  webhookTimestamp: Schema.Number,
});

export const OAuthAppBase = Schema.Struct({
  action: Schema.String,
  createdAt: Schema.Date,
  oauthClientId: Schema.String,
  organizationId: Schema.String,
  type: Schema.String,
  webhookId: Schema.String,
  webhookTimestamp: Schema.Number,
});

export const AgentSessionEvent = Schema.Struct({
  ...AgentSessionEventBase.fields,
  type: Schema.Literal("AgentSessionEvent"),
});

export const IssueSlaEvent = Schema.Struct({
  ...IssueSlaBase.fields,
  type: Schema.Literal("IssueSLA"),
});

export const OAuthAppEvent = Schema.Struct({
  ...OAuthAppBase.fields,
  type: Schema.Literal("OAuthApp"),
});

export const TeamAccessChangedEvent = Schema.Struct({
  ...TeamAccessChangedBase.fields,
  type: Schema.Literal("PermissionChange"),
});

export const NotificationEvent = Schema.Struct({
  ...NotificationEventBase.fields,
  notification: Notification,
  type: Schema.Literal("AppUserNotification"),
});

export const IGNORED_LINEAR_EVENT = "ignoredLinearEvent";

export const MODELLED_LINEAR_EVENT_TYPES = [
  "AgentSessionEvent",
  "AppUserNotification",
  "Attachment",
  "AuditEntry",
  "Comment",
  "Customer",
  "CustomerNeed",
  "Cycle",
  "Document",
  "Initiative",
  "InitiativeUpdate",
  "Issue",
  "IssueLabel",
  "IssueSLA",
  "OAuthApp",
  "PermissionChange",
  "Project",
  "ProjectUpdate",
  "Reaction",
  "User",
] as const;

const modelledEventTypes: ReadonlyArray<string> = MODELLED_LINEAR_EVENT_TYPES;

export const IgnoredEvent = Schema.Struct({
  _tag: Schema.optionalWith(Schema.Literal(IGNORED_LINEAR_EVENT), {
    default: () => IGNORED_LINEAR_EVENT,
  }),
  action: Schema.String,
  type: Schema.String.pipe(Schema.filter((value) => !Array.contains(modelledEventTypes, value))),
});

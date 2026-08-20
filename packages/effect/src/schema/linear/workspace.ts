import { Schema } from "effect";
import {
  CommentChild,
  CustomerChild,
  CustomerStatusChild,
  CustomerTierChild,
  IssueChild,
  IssueWithDescriptionChild,
  ProjectChild,
  UserChild,
} from "./children";
import { Attachment } from "./issues";

export const AgentActivity = Schema.Struct({
  agentSessionId: Schema.String,
  archivedAt: Schema.optional(Schema.NullOr(Schema.String)),
  content: Schema.Unknown,
  createdAt: Schema.String,
  id: Schema.String,
  signal: Schema.optional(Schema.NullOr(Schema.String)),
  signalMetadata: Schema.optional(Schema.NullOr(Schema.Unknown)),
  sourceCommentId: Schema.optional(Schema.NullOr(Schema.String)),
  updatedAt: Schema.String,
  user: UserChild,
  userId: Schema.String,
});

export const AgentSession = Schema.Struct({
  appUserId: Schema.String,
  archivedAt: Schema.optional(Schema.NullOr(Schema.String)),
  comment: Schema.optional(Schema.NullOr(CommentChild)),
  commentId: Schema.optional(Schema.NullOr(Schema.String)),
  createdAt: Schema.String,
  creator: Schema.optional(Schema.NullOr(UserChild)),
  creatorId: Schema.optional(Schema.NullOr(Schema.String)),
  endedAt: Schema.optional(Schema.NullOr(Schema.String)),
  id: Schema.String,
  issue: Schema.optional(Schema.NullOr(IssueWithDescriptionChild)),
  issueId: Schema.optional(Schema.NullOr(Schema.String)),
  organizationId: Schema.String,
  sourceCommentId: Schema.optional(Schema.NullOr(Schema.String)),
  sourceMetadata: Schema.optional(Schema.NullOr(Schema.Unknown)),
  startedAt: Schema.optional(Schema.NullOr(Schema.String)),
  status: Schema.String,
  summary: Schema.optional(Schema.NullOr(Schema.String)),
  type: Schema.String,
  updatedAt: Schema.String,
  url: Schema.optional(Schema.NullOr(Schema.String)),
});

export const OrganizationOrigin = Schema.Struct({
  type: Schema.String,
});

export const TeamWithParent = Schema.Struct({
  displayName: Schema.String,
  id: Schema.String,
  key: Schema.String,
  name: Schema.String,
  parentId: Schema.optional(Schema.NullOr(Schema.String)),
});

export const TeamOrigin = Schema.Struct({
  team: TeamWithParent,
  type: Schema.String,
});

export const GuidanceRuleOrigin = Schema.Union(OrganizationOrigin, TeamOrigin);

export const GuidanceRule = Schema.Struct({
  body: Schema.String,
  origin: GuidanceRuleOrigin,
});

export const AuditEntry = Schema.Struct({
  actorId: Schema.optional(Schema.NullOr(Schema.String)),
  archivedAt: Schema.optional(Schema.NullOr(Schema.String)),
  countryCode: Schema.optional(Schema.NullOr(Schema.String)),
  createdAt: Schema.String,
  id: Schema.String,
  ip: Schema.optional(Schema.NullOr(Schema.String)),
  metadata: Schema.optional(Schema.NullOr(Schema.Unknown)),
  organizationId: Schema.String,
  requestInformation: Schema.optional(Schema.NullOr(Schema.Unknown)),
  type: Schema.String,
  updatedAt: Schema.String,
});

export const CustomerNeed = Schema.Struct({
  archivedAt: Schema.optional(Schema.NullOr(Schema.String)),
  attachment: Schema.optional(Schema.NullOr(Attachment)),
  attachmentId: Schema.optional(Schema.NullOr(Schema.String)),
  body: Schema.optional(Schema.NullOr(Schema.String)),
  commentId: Schema.optional(Schema.NullOr(Schema.String)),
  createdAt: Schema.String,
  creatorId: Schema.optional(Schema.NullOr(Schema.String)),
  customer: Schema.optional(Schema.NullOr(CustomerChild)),
  customerId: Schema.optional(Schema.NullOr(Schema.String)),
  id: Schema.String,
  issue: Schema.optional(Schema.NullOr(IssueChild)),
  issueId: Schema.optional(Schema.NullOr(Schema.String)),
  originalIssueId: Schema.optional(Schema.NullOr(Schema.String)),
  priority: Schema.Number,
  project: Schema.optional(Schema.NullOr(ProjectChild)),
  projectAttachmentId: Schema.optional(Schema.NullOr(Schema.String)),
  projectId: Schema.optional(Schema.NullOr(Schema.String)),
  updatedAt: Schema.String,
});

export const Customer = Schema.Struct({
  approximateNeedCount: Schema.Number,
  archivedAt: Schema.optional(Schema.NullOr(Schema.String)),
  createdAt: Schema.String,
  domains: Schema.mutable(Schema.Array(Schema.String)),
  externalIds: Schema.mutable(Schema.Array(Schema.String)),
  id: Schema.String,
  logoUrl: Schema.optional(Schema.NullOr(Schema.String)),
  mainSourceId: Schema.optional(Schema.NullOr(Schema.String)),
  name: Schema.String,
  ownerId: Schema.optional(Schema.NullOr(Schema.String)),
  revenue: Schema.optional(Schema.NullOr(Schema.Number)),
  size: Schema.optional(Schema.NullOr(Schema.Number)),
  slackChannelId: Schema.optional(Schema.NullOr(Schema.String)),
  slugId: Schema.String,
  status: Schema.optional(Schema.NullOr(CustomerStatusChild)),
  statusId: Schema.optional(Schema.NullOr(Schema.String)),
  tier: Schema.optional(Schema.NullOr(CustomerTierChild)),
  tierId: Schema.optional(Schema.NullOr(Schema.String)),
  updatedAt: Schema.String,
  url: Schema.String,
});

export const User = Schema.Struct({
  active: Schema.Boolean,
  admin: Schema.Boolean,
  app: Schema.Boolean,
  archivedAt: Schema.optional(Schema.NullOr(Schema.String)),
  avatarUrl: Schema.optional(Schema.NullOr(Schema.String)),
  createdAt: Schema.String,
  description: Schema.optional(Schema.NullOr(Schema.String)),
  disableReason: Schema.optional(Schema.NullOr(Schema.String)),
  displayName: Schema.String,
  email: Schema.String,
  guest: Schema.Boolean,
  id: Schema.String,
  name: Schema.String,
  owner: Schema.optional(Schema.NullOr(Schema.Boolean)),
  timezone: Schema.optional(Schema.NullOr(Schema.String)),
  updatedAt: Schema.String,
  url: Schema.String,
});

import type { OtherNotificationType } from "@linear/sdk";
import { Schema } from "effect";
import {
  CommentChild,
  DocumentChild,
  IssueWithDescriptionChild,
  ProjectChild,
  ProjectUpdateChild,
  UserChild,
} from "./children";
import { OtherNotificationTypeValues } from "./otherNotificationTypes";

export const IssueAssignedToYouNotification = Schema.Struct({
  actor: Schema.optional(Schema.NullOr(UserChild)),
  actorId: Schema.optional(Schema.NullOr(Schema.String)),
  archivedAt: Schema.optional(Schema.NullOr(Schema.String)),
  createdAt: Schema.String,
  externalUserActorId: Schema.optional(Schema.NullOr(Schema.String)),
  id: Schema.String,
  issue: IssueWithDescriptionChild,
  issueId: Schema.String,
  type: Schema.Literal("issueAssignedToYou"),
  updatedAt: Schema.String,
  userId: Schema.String,
});

export const IssueCommentMentionNotification = Schema.Struct({
  actor: Schema.optional(Schema.NullOr(UserChild)),
  actorId: Schema.optional(Schema.NullOr(Schema.String)),
  archivedAt: Schema.optional(Schema.NullOr(Schema.String)),
  comment: CommentChild,
  commentId: Schema.String,
  createdAt: Schema.String,
  externalUserActorId: Schema.optional(Schema.NullOr(Schema.String)),
  id: Schema.String,
  issue: IssueWithDescriptionChild,
  issueId: Schema.String,
  parentComment: Schema.optional(Schema.NullOr(CommentChild)),
  parentCommentId: Schema.optional(Schema.NullOr(Schema.String)),
  type: Schema.Literal("issueCommentMention"),
  updatedAt: Schema.String,
  userId: Schema.String,
});

export const IssueCommentReactionNotification = Schema.Struct({
  actor: Schema.optional(Schema.NullOr(UserChild)),
  actorId: Schema.optional(Schema.NullOr(Schema.String)),
  archivedAt: Schema.optional(Schema.NullOr(Schema.String)),
  comment: CommentChild,
  commentId: Schema.String,
  createdAt: Schema.String,
  externalUserActorId: Schema.optional(Schema.NullOr(Schema.String)),
  id: Schema.String,
  issue: IssueWithDescriptionChild,
  issueId: Schema.String,
  parentComment: Schema.optional(Schema.NullOr(CommentChild)),
  parentCommentId: Schema.optional(Schema.NullOr(Schema.String)),
  reactionEmoji: Schema.String,
  type: Schema.Literal("issueCommentReaction"),
  updatedAt: Schema.String,
  userId: Schema.String,
});

export const IssueEmojiReactionNotification = Schema.Struct({
  actor: Schema.optional(Schema.NullOr(UserChild)),
  actorId: Schema.optional(Schema.NullOr(Schema.String)),
  archivedAt: Schema.optional(Schema.NullOr(Schema.String)),
  createdAt: Schema.String,
  externalUserActorId: Schema.optional(Schema.NullOr(Schema.String)),
  id: Schema.String,
  issue: IssueWithDescriptionChild,
  issueId: Schema.String,
  reactionEmoji: Schema.String,
  type: Schema.Literal("issueEmojiReaction"),
  updatedAt: Schema.String,
  userId: Schema.String,
});

export const IssueMentionNotification = Schema.Struct({
  actor: Schema.optional(Schema.NullOr(UserChild)),
  actorId: Schema.optional(Schema.NullOr(Schema.String)),
  archivedAt: Schema.optional(Schema.NullOr(Schema.String)),
  createdAt: Schema.String,
  externalUserActorId: Schema.optional(Schema.NullOr(Schema.String)),
  id: Schema.String,
  issue: IssueWithDescriptionChild,
  issueId: Schema.String,
  type: Schema.Literal("issueMention"),
  updatedAt: Schema.String,
  userId: Schema.String,
});

export const IssueNewCommentNotification = Schema.Struct({
  actor: Schema.optional(Schema.NullOr(UserChild)),
  actorId: Schema.optional(Schema.NullOr(Schema.String)),
  archivedAt: Schema.optional(Schema.NullOr(Schema.String)),
  comment: CommentChild,
  commentId: Schema.String,
  createdAt: Schema.String,
  externalUserActorId: Schema.optional(Schema.NullOr(Schema.String)),
  id: Schema.String,
  issue: IssueWithDescriptionChild,
  issueId: Schema.String,
  parentComment: Schema.optional(Schema.NullOr(CommentChild)),
  parentCommentId: Schema.optional(Schema.NullOr(Schema.String)),
  type: Schema.Literal("issueNewComment"),
  updatedAt: Schema.String,
  userId: Schema.String,
});

export const IssueStatusChangedNotification = Schema.Struct({
  actor: Schema.optional(Schema.NullOr(UserChild)),
  actorId: Schema.optional(Schema.NullOr(Schema.String)),
  archivedAt: Schema.optional(Schema.NullOr(Schema.String)),
  createdAt: Schema.String,
  externalUserActorId: Schema.optional(Schema.NullOr(Schema.String)),
  id: Schema.String,
  issue: IssueWithDescriptionChild,
  issueId: Schema.String,
  type: Schema.Literal("issueStatusChanged"),
  updatedAt: Schema.String,
  userId: Schema.String,
});

export const IssueUnassignedFromYouNotification = Schema.Struct({
  actor: Schema.optional(Schema.NullOr(UserChild)),
  actorId: Schema.optional(Schema.NullOr(Schema.String)),
  archivedAt: Schema.optional(Schema.NullOr(Schema.String)),
  createdAt: Schema.String,
  externalUserActorId: Schema.optional(Schema.NullOr(Schema.String)),
  id: Schema.String,
  issue: IssueWithDescriptionChild,
  issueId: Schema.String,
  type: Schema.Literal("issueUnassignedFromYou"),
  updatedAt: Schema.String,
  userId: Schema.String,
});

export const OtherNotification = Schema.Struct({
  actor: Schema.optional(Schema.NullOr(UserChild)),
  actorId: Schema.optional(Schema.NullOr(Schema.String)),
  archivedAt: Schema.optional(Schema.NullOr(Schema.String)),
  comment: Schema.optional(Schema.NullOr(CommentChild)),
  commentId: Schema.optional(Schema.NullOr(Schema.String)),
  createdAt: Schema.String,
  document: Schema.optional(Schema.NullOr(DocumentChild)),
  documentId: Schema.optional(Schema.NullOr(Schema.String)),
  externalUserActorId: Schema.optional(Schema.NullOr(Schema.String)),
  id: Schema.String,
  issue: Schema.optional(Schema.NullOr(IssueWithDescriptionChild)),
  issueId: Schema.optional(Schema.NullOr(Schema.String)),
  parentComment: Schema.optional(Schema.NullOr(CommentChild)),
  parentCommentId: Schema.optional(Schema.NullOr(Schema.String)),
  project: Schema.optional(Schema.NullOr(ProjectChild)),
  projectId: Schema.optional(Schema.NullOr(Schema.String)),
  projectUpdate: Schema.optional(Schema.NullOr(ProjectUpdateChild)),
  projectUpdateId: Schema.optional(Schema.NullOr(Schema.String)),
  reactionEmoji: Schema.optional(Schema.NullOr(Schema.String)),
  type: Schema.Enums(OtherNotificationTypeValues) as Schema.Schema<OtherNotificationType>,
  updatedAt: Schema.String,
  userId: Schema.String,
});

export const Notification = Schema.Union(
  IssueAssignedToYouNotification,
  IssueCommentMentionNotification,
  IssueCommentReactionNotification,
  IssueEmojiReactionNotification,
  IssueMentionNotification,
  IssueNewCommentNotification,
  IssueStatusChangedNotification,
  IssueUnassignedFromYouNotification,
  OtherNotification,
);

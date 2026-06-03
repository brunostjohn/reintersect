import {
  type NotificationKey,
  NotificationKeySchema,
  NotificationKeys,
  type PostNotificationKey,
  PostNotificationKeySchema,
  type ReplyNotificationKey,
  ReplyNotificationKeySchema,
  type TeamMemberNotificationKey,
  TeamMemberNotificationKeySchema,
  type TeamNotificationKey,
  TeamNotificationKeySchema,
} from "@reintersect/effect/schema";

export type TeamDeleteKey = TeamNotificationKey;
export type TeamMemberDeleteKey = TeamMemberNotificationKey;
export type PostDeleteKey = PostNotificationKey;
export type ReplyDeleteKey = ReplyNotificationKey;
export type NotificationDeleteKeys = NotificationKey;

export const TeamDeleteKeySchema = TeamNotificationKeySchema;
export const TeamMemberDeleteKeySchema = TeamMemberNotificationKeySchema;
export const PostDeleteKeySchema = PostNotificationKeySchema;
export const ReplyDeleteKeySchema = ReplyNotificationKeySchema;
export const NotificationDeleteKeySchema = NotificationKeySchema;

export { NotificationKeys };

export const CreateNotificationDeleteKeys = NotificationKeys;

export const CreateTeamDeleteKey = CreateNotificationDeleteKeys.team;
export const CreateTeamMemberDeleteKey = CreateNotificationDeleteKeys.teamMember;
export const CreatePostDeleteKey = CreateNotificationDeleteKeys.post;
export const CreateReplyDeleteKey = CreateNotificationDeleteKeys.reply;

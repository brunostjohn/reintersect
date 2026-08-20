import { Brand, Schema } from "effect";

export type TeamNotificationKey = string & Brand.Brand<"TeamNotificationKey">;
const TeamNotificationKey = Brand.refined<TeamNotificationKey>(
  (s) => s.startsWith("team::") && !s.includes("::member::"),
  (s) => Brand.error(`Expected ${s} to be a team notification key`),
);

export type TeamMemberNotificationKey = string & Brand.Brand<"TeamMemberNotificationKey">;
const TeamMemberNotificationKey = Brand.refined<TeamMemberNotificationKey>(
  (s) => s.startsWith("team::") && s.includes("::member::"),
  (s) => Brand.error(`Expected ${s} to be a team member notification key`),
);

export type PostNotificationKey = string & Brand.Brand<"PostNotificationKey">;
const PostNotificationKey = Brand.refined<PostNotificationKey>(
  (s) => s.startsWith("post::"),
  (s) => Brand.error(`Expected ${s} to be a post notification key`),
);

export type ReplyNotificationKey = string & Brand.Brand<"ReplyNotificationKey">;
const ReplyNotificationKey = Brand.refined<ReplyNotificationKey>(
  (s) => s.startsWith("reply::"),
  (s) => Brand.error(`Expected ${s} to be a reply notification key`),
);

export type ConversationNotificationKey = string & Brand.Brand<"ConversationNotificationKey">;
const ConversationNotificationKey = Brand.refined<ConversationNotificationKey>(
  (s) => s.startsWith("conversation::"),
  (s) => Brand.error(`Expected ${s} to be a conversation notification key`),
);

export type AgentConversationNotificationKey = string &
  Brand.Brand<"AgentConversationNotificationKey">;
const AgentConversationNotificationKey = Brand.refined<AgentConversationNotificationKey>(
  (s) => s.startsWith("agentConversation::"),
  (s) => Brand.error(`Expected ${s} to be an agent conversation notification key`),
);

export type NotificationKey =
  | TeamNotificationKey
  | TeamMemberNotificationKey
  | PostNotificationKey
  | ReplyNotificationKey
  | ConversationNotificationKey
  | AgentConversationNotificationKey;

export const TeamNotificationKeySchema = Schema.String.pipe(Schema.fromBrand(TeamNotificationKey));

export const TeamMemberNotificationKeySchema = Schema.String.pipe(
  Schema.fromBrand(TeamMemberNotificationKey),
);

export const PostNotificationKeySchema = Schema.String.pipe(Schema.fromBrand(PostNotificationKey));

export const ReplyNotificationKeySchema = Schema.String.pipe(
  Schema.fromBrand(ReplyNotificationKey),
);

export const ConversationNotificationKeySchema = Schema.String.pipe(
  Schema.fromBrand(ConversationNotificationKey),
);

export const AgentConversationNotificationKeySchema = Schema.String.pipe(
  Schema.fromBrand(AgentConversationNotificationKey),
);

export const NotificationKeySchema = Schema.Union(
  TeamMemberNotificationKeySchema,
  TeamNotificationKeySchema,
  PostNotificationKeySchema,
  ReplyNotificationKeySchema,
  ConversationNotificationKeySchema,
  AgentConversationNotificationKeySchema,
);

export const NotificationKeys = {
  team: (teamId: string) => TeamNotificationKey(`team::${teamId}`),
  teamMember: (teamId: string, memberId: string) =>
    TeamMemberNotificationKey(`team::${teamId}::member::${memberId}`),
  post: (postId: string) => PostNotificationKey(`post::${postId}`),
  reply: (replyId: string) => ReplyNotificationKey(`reply::${replyId}`),
  conversation: (memberId: string) => ConversationNotificationKey(`conversation::${memberId}`),
  agentConversation: (conversationId: string) =>
    AgentConversationNotificationKey(`agentConversation::${conversationId}`),
} as const;

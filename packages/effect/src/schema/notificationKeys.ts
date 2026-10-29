import { Brand, Schema } from "effect";

export type TeamNotificationKey = string & Brand.Brand<"TeamNotificationKey">;
const TeamNotificationKey = Brand.refined<TeamNotificationKey>(
  (s) => /^team::[^:]+$/.test(s),
  (s) => Brand.error(`Expected ${s} to be a team notification key`),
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

export type DecisionNotificationKey = string & Brand.Brand<"DecisionNotificationKey">;
const DecisionNotificationKey = Brand.refined<DecisionNotificationKey>(
  (s) => s.startsWith("decision::"),
  (s) => Brand.error(`Expected ${s} to be a decision notification key`),
);

export type CallNotificationKey = string & Brand.Brand<"CallNotificationKey">;
const CallNotificationKey = Brand.refined<CallNotificationKey>(
  (s) => s.startsWith("call::"),
  (s) => Brand.error(`Expected ${s} to be a call notification key`),
);

export type CallMirrorNotificationKey = string & Brand.Brand<"CallMirrorNotificationKey">;
const CallMirrorNotificationKey = Brand.refined<CallMirrorNotificationKey>(
  (s) => /^callMirror::[^:]+$/.test(s),
  (s) => Brand.error(`Expected ${s} to be a call mirror notification key`),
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

export type AppStreamNotificationKey = string & Brand.Brand<"AppStreamNotificationKey">;
const AppStreamNotificationKey = Brand.refined<AppStreamNotificationKey>(
  (s) => s.startsWith("appStream::"),
  (s) => Brand.error(`Expected ${s} to be an app stream notification key`),
);

export type AppPublishRequestNotificationKey = string &
  Brand.Brand<"AppPublishRequestNotificationKey">;
const AppPublishRequestNotificationKey = Brand.refined<AppPublishRequestNotificationKey>(
  (s) => /^appPublishRequest::[^:]+$/.test(s),
  (s) => Brand.error(`Expected ${s} to be an app publish request notification key`),
);

export type PollNotificationKey = string & Brand.Brand<"PollNotificationKey">;
const PollNotificationKey = Brand.refined<PollNotificationKey>(
  (s) => /^poll::[^:]+$/.test(s),
  (s) => Brand.error(`Expected ${s} to be a poll notification key`),
);

export type ChatMessageNotificationKey = string & Brand.Brand<"ChatMessageNotificationKey">;
const ChatMessageNotificationKey = Brand.refined<ChatMessageNotificationKey>(
  (s) => s.startsWith("chatMessage::"),
  (s) => Brand.error(`Expected ${s} to be a chat message notification key`),
);

export type StoryNotificationKey = string & Brand.Brand<"StoryNotificationKey">;
const StoryNotificationKey = Brand.refined<StoryNotificationKey>(
  (s) => s.startsWith("story::"),
  (s) => Brand.error(`Expected ${s} to be a story notification key`),
);

export type NotificationKey =
  | PollNotificationKey
  | TeamNotificationKey
  | PostNotificationKey
  | ReplyNotificationKey
  | DecisionNotificationKey
  | CallNotificationKey
  | CallMirrorNotificationKey
  | ConversationNotificationKey
  | AgentConversationNotificationKey
  | AppStreamNotificationKey
  | ChatMessageNotificationKey
  | AppPublishRequestNotificationKey
  | StoryNotificationKey;

export const TeamNotificationKeySchema = Schema.String.pipe(Schema.fromBrand(TeamNotificationKey));

export const PostNotificationKeySchema = Schema.String.pipe(Schema.fromBrand(PostNotificationKey));

export const ReplyNotificationKeySchema = Schema.String.pipe(
  Schema.fromBrand(ReplyNotificationKey),
);

export const DecisionNotificationKeySchema = Schema.String.pipe(
  Schema.fromBrand(DecisionNotificationKey),
);

export const CallNotificationKeySchema = Schema.String.pipe(Schema.fromBrand(CallNotificationKey));

export const CallMirrorNotificationKeySchema = Schema.String.pipe(
  Schema.fromBrand(CallMirrorNotificationKey),
);

export const ConversationNotificationKeySchema = Schema.String.pipe(
  Schema.fromBrand(ConversationNotificationKey),
);

export const AgentConversationNotificationKeySchema = Schema.String.pipe(
  Schema.fromBrand(AgentConversationNotificationKey),
);

export const AppStreamNotificationKeySchema = Schema.String.pipe(
  Schema.fromBrand(AppStreamNotificationKey),
);

export const AppPublishRequestNotificationKeySchema = Schema.String.pipe(
  Schema.fromBrand(AppPublishRequestNotificationKey),
);

export const PollNotificationKeySchema = Schema.String.pipe(Schema.fromBrand(PollNotificationKey));

export const ChatMessageNotificationKeySchema = Schema.String.pipe(
  Schema.fromBrand(ChatMessageNotificationKey),
);

export const StoryNotificationKeySchema = Schema.String.pipe(
  Schema.fromBrand(StoryNotificationKey),
);

export const NotificationKeySchema = Schema.Union(
  PollNotificationKeySchema,
  TeamNotificationKeySchema,
  PostNotificationKeySchema,
  ReplyNotificationKeySchema,
  DecisionNotificationKeySchema,
  CallNotificationKeySchema,
  CallMirrorNotificationKeySchema,
  ConversationNotificationKeySchema,
  AgentConversationNotificationKeySchema,
  AppStreamNotificationKeySchema,
  ChatMessageNotificationKeySchema,
  AppPublishRequestNotificationKeySchema,
  StoryNotificationKeySchema,
);

export const NotificationKeys = {
  poll: (pollId: string) => PollNotificationKey(`poll::${pollId}`),
  team: (teamId: string) => TeamNotificationKey(`team::${teamId}`),
  post: (postId: string) => PostNotificationKey(`post::${postId}`),
  reply: (replyId: string) => ReplyNotificationKey(`reply::${replyId}`),
  decision: (decisionId: string) => DecisionNotificationKey(`decision::${decisionId}`),
  call: (callId: string) => CallNotificationKey(`call::${callId}`),
  callMirror: (mirrorId: string) => CallMirrorNotificationKey(`callMirror::${mirrorId}`),
  conversation: (memberId: string) => ConversationNotificationKey(`conversation::${memberId}`),
  agentConversation: (conversationId: string) =>
    AgentConversationNotificationKey(`agentConversation::${conversationId}`),
  agentConversationShare: (conversationId: string, memberId: string) =>
    AgentConversationNotificationKey(`agentConversation::${conversationId}::share::${memberId}`),
  appStream: (appStreamId: string) => AppStreamNotificationKey(`appStream::${appStreamId}`),
  chatMessage: (messageId: string) => ChatMessageNotificationKey(`chatMessage::${messageId}`),
  appPublishRequest: (requestId: string) =>
    AppPublishRequestNotificationKey(`appPublishRequest::${requestId}`),
  story: (storyId: string) => StoryNotificationKey(`story::${storyId}`),
} as const;

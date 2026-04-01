import { Brand, Schema } from "effect";

export type TeamDeleteKey = string & Brand.Brand<"TeamDeleteKey">;
const TeamDeleteKey = Brand.refined<TeamDeleteKey>(
  (s) => s.startsWith("team::"),
  (s) => Brand.error(`Expected ${s} to be a team delete key`),
);

export type TeamMemberDeleteKey = string & Brand.Brand<"TeamMemberDeleteKey">;
const TeamMemberDeleteKey = Brand.refined<TeamMemberDeleteKey>(
  (s) => s.startsWith("team::") && s.includes("::member::"),
  (s) => Brand.error(`Expected ${s} to be a team member delete key`),
);

export type PostDeleteKey = string & Brand.Brand<"PostDeleteKey">;
const PostDeleteKey = Brand.refined<PostDeleteKey>(
  (s) => s.startsWith("post::"),
  (s) => Brand.error(`Expected ${s} to be a post delete key`),
);

export type ReplyDeleteKey = string & Brand.Brand<"ReplyDeleteKey">;
const ReplyDeleteKey = Brand.refined<ReplyDeleteKey>(
  (s) => s.startsWith("reply::"),
  (s) => Brand.error(`Expected ${s} to be a reply delete key`),
);

export type NotificationDeleteKeys =
  | TeamDeleteKey
  | TeamMemberDeleteKey
  | PostDeleteKey
  | ReplyDeleteKey;

export const TeamDeleteKeySchema = Schema.String.pipe(Schema.fromBrand(TeamDeleteKey));

export const TeamMemberDeleteKeySchema = Schema.String.pipe(Schema.fromBrand(TeamMemberDeleteKey));

export const PostDeleteKeySchema = Schema.String.pipe(Schema.fromBrand(PostDeleteKey));

export const ReplyDeleteKeySchema = Schema.String.pipe(Schema.fromBrand(ReplyDeleteKey));

export const NotificationDeleteKeySchema = Schema.Union(
  TeamMemberDeleteKeySchema, // Needs to be first because it's more specific then the TeamDeleteKey
  TeamDeleteKeySchema,
  PostDeleteKeySchema,
  ReplyDeleteKeySchema,
);

export const CreateNotificationDeleteKeys = {
  team: (teamId: string) => TeamDeleteKey(`team::${teamId}`),
  teamMember: (teamId: string, memberId: string) =>
    TeamMemberDeleteKey(`team::${teamId}::member::${memberId}`),
  post: (postId: string) => PostDeleteKey(`post::${postId}`),
  reply: (replyId: string) => ReplyDeleteKey(`reply::${replyId}`),
} as const;

export const CreateTeamDeleteKey = CreateNotificationDeleteKeys.team;
export const CreateTeamMemberDeleteKey = CreateNotificationDeleteKeys.teamMember;
export const CreatePostDeleteKey = CreateNotificationDeleteKeys.post;
export const CreateReplyDeleteKey = CreateNotificationDeleteKeys.reply;

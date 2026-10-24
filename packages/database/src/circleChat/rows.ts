import type {
  ConversationSurfaceRows,
  SurfaceParticipant,
  SurfacePost,
  SurfaceTeam,
  SurfaceTitle,
} from "#circleChat/types";
import { Array, Option, Order, pipe, Record } from "effect";
import { decodeUlidTime, ulidJustBefore } from "#ulid";

export const conversationMemberId = (postId: string, memberId: string) => `${postId}_${memberId}`;

export const anchorEntryId = (feedEventId: string) =>
  decodeUlidTime(feedEventId) === 0 ? feedEventId : ulidJustBefore(feedEventId);

export const isVisibleConversation = (post: Pick<SurfacePost, "appStreamId" | "promotedAt">) =>
  post.appStreamId === null || post.promotedAt !== null;

const mergeParticipants = (entries: ReadonlyArray<SurfaceParticipant>) =>
  pipe(
    Array.groupBy(entries, ({ memberId }) => memberId),
    Record.values,
    Array.map(([first, ...rest]) => ({
      memberId: first.memberId,
      messageCount: Array.reduce(rest, first.messageCount, (sum, row) => sum + row.messageCount),
      lastMessageAt: Array.reduce(rest, first.lastMessageAt, (latest, row) =>
        Order.max(Order.Date)(latest, row.lastMessageAt),
      ),
    })),
  );

export interface ConversationSurfaceRowsOptions {
  readonly post: SurfacePost;
  readonly title: SurfaceTitle;
  readonly team: SurfaceTeam;
  readonly feedEventId: Option.Option<string>;
  readonly participants: ReadonlyArray<SurfaceParticipant>;
  readonly lastReplyAt: Option.Option<Date>;
  readonly engaged: boolean;
}

export const conversationSurfaceRows = ({
  post,
  title,
  team,
  feedEventId,
  participants,
  lastReplyAt,
  engaged,
}: ConversationSurfaceRowsOptions): Option.Option<ConversationSurfaceRows> => {
  if (!isVisibleConversation(post)) return Option.none();

  const members = mergeParticipants(participants);
  const lastMessageAt = Option.match(lastReplyAt, {
    onNone: () => post.createdAt,
    onSome: (replyAt) => Order.max(Order.Date)(post.createdAt, replyAt),
  });
  const anchored = !post.fromChat && team.kind === "chat" && team.chatCapable;

  return Option.some({
    card: {
      id: post.id,
      teamId: post.teamId,
      ...title,
      phase: "discussing",
      phaseSource: "machine",
      phaseChangedAt: post.createdAt,
      engaged,
      lastMessageAt,
      createdAt: post.createdAt,
    },
    members: Array.map(members, (member) => ({
      id: conversationMemberId(post.id, member.memberId),
      teamId: post.teamId,
      postId: post.id,
      memberId: member.memberId,
      participant: true,
      messageCount: member.messageCount,
      lastMessageAt: member.lastMessageAt,
    })),
    anchor: pipe(
      feedEventId,
      Option.filter(() => anchored),
      Option.map((eventId) => ({
        id: anchorEntryId(eventId),
        teamId: post.teamId,
        kind: "conversation" as const,
        postId: post.id,
        createdAt: post.createdAt,
      })),
    ),
  });
};

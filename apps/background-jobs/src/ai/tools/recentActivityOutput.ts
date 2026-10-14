import { CircleViewSchema, ConversationPhaseSchema } from "@reintersect/effect/schema";
import { PUBLIC_RECENT_ACTIVITY_KINDS } from "@reintersect/effect/services";
import { Schema } from "effect";

export const RECENT_ACTIVITY_OUTPUT_KINDS = [...PUBLIC_RECENT_ACTIVITY_KINDS, "searched"] as const;

export const RecentActivityOutputKind = Schema.Literal(...RECENT_ACTIVITY_OUTPUT_KINDS);
export type RecentActivityOutputKind = typeof RecentActivityOutputKind.Type;

const DisplayName = Schema.NullOr(Schema.String);

const Phase = Schema.NullOr(ConversationPhaseSchema).pipe(
  Schema.annotations({
    description: "Where the Conversation stands in the circle chat, or null when it has no card.",
  }),
);

export const CircleSummary = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  slug: Schema.String,
  emoji: Schema.String,
});
export type CircleSummary = typeof CircleSummary.Type;

export const PostSummary = Schema.Struct({
  postId: Schema.String,
  title: Schema.String,
  phase: Phase,
  snippet: Schema.String,
  authorName: DisplayName,
  url: Schema.String,
  circle: CircleSummary,
});
export type PostSummary = typeof PostSummary.Type;

export const ReplySummary = Schema.Struct({
  replyId: Schema.String,
  parentReplyId: Schema.NullOr(Schema.String),
  snippet: Schema.String,
  authorName: DisplayName,
  url: Schema.String,
  post: Schema.Struct({
    postId: Schema.String,
    title: Schema.String,
    phase: Phase,
    url: Schema.String,
    circle: CircleSummary,
  }),
});
export type ReplySummary = typeof ReplySummary.Type;

export const ChatMessageSummary = Schema.Struct({
  messageId: Schema.String,
  snippet: Schema.String,
  authorName: DisplayName,
  url: Schema.String,
  circle: CircleSummary,
  conversation: Schema.NullOr(
    Schema.Struct({
      postId: Schema.String,
      title: Schema.String,
      phase: Phase,
      url: Schema.String,
    }),
  ).pipe(
    Schema.annotations({
      description:
        "The Conversation the message is filed in, or null while it is still unfiled in the circle chat.",
    }),
  ),
});
export type ChatMessageSummary = typeof ChatMessageSummary.Type;

export const MessageSummary = Schema.Struct({
  messageId: Schema.String,
  counterpartName: DisplayName,
  snippet: Schema.String,
  url: Schema.String,
});
export type MessageSummary = typeof MessageSummary.Type;

export const MemberSummary = Schema.Struct({ name: DisplayName, url: Schema.String });
export type MemberSummary = typeof MemberSummary.Type;

const timing = {
  at: Schema.Date.pipe(Schema.annotations({ description: "When it last happened." })),
  ago: Schema.String.pipe(Schema.annotations({ description: "The same moment relative to now." })),
  count: Schema.Int.pipe(
    Schema.annotations({ description: "How many consecutive repeats this entry stands for." }),
  ),
};

export const ReactionTargetSummary = Schema.Union(
  Schema.Struct({ type: Schema.Literal("post"), post: PostSummary }),
  Schema.Struct({ type: Schema.Literal("reply"), reply: ReplySummary }),
  Schema.Struct({ type: Schema.Literal("chatMessage"), message: ChatMessageSummary }),
  Schema.Struct({ type: Schema.Literal("dm"), message: MessageSummary }),
);

export const SearchSelection = Schema.NullOr(
  Schema.Union(
    Schema.Struct({ type: Schema.Literal("post"), title: Schema.String, url: Schema.String }),
    Schema.Struct({ type: Schema.Literal("circle"), name: Schema.String, url: Schema.String }),
    Schema.Struct({ type: Schema.Literal("member"), name: DisplayName, url: Schema.String }),
  ),
);

export const RecentActivityOutputEntry = Schema.Union(
  Schema.Struct({
    kind: Schema.Literal("postCreated", "postEdited", "postViewed"),
    ...timing,
    post: PostSummary,
  }),
  Schema.Struct({
    kind: Schema.Literal("replyCreated", "replyEdited"),
    ...timing,
    reply: ReplySummary,
  }),
  Schema.Struct({
    kind: Schema.Literal("chatMessageSent", "chatMessageEdited"),
    ...timing,
    message: ChatMessageSummary,
  }),
  Schema.Struct({
    kind: Schema.Literal("circleViewed"),
    ...timing,
    circle: CircleSummary,
    view: CircleViewSchema.pipe(
      Schema.annotations({
        description:
          "Which view of the circle was open: its chat, Conversations, Board, Table, Files, or Apps log.",
      }),
    ),
    url: Schema.String,
  }),
  Schema.Struct({
    kind: Schema.Literal("reactionGiven"),
    ...timing,
    emoji: Schema.String,
    target: ReactionTargetSummary,
  }),
  Schema.Struct({ kind: Schema.Literal("dmSent"), ...timing, message: MessageSummary }),
  Schema.Struct({
    kind: Schema.Literal("dmViewed"),
    ...timing,
    memberId: Schema.String,
    counterpartName: DisplayName,
    url: Schema.String,
  }),
  Schema.Struct({
    kind: Schema.Literal("searched"),
    ...timing,
    query: Schema.String,
    selected: SearchSelection,
  }),
);
export type RecentActivityOutputEntry = typeof RecentActivityOutputEntry.Type;

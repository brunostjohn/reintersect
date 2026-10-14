import type { QueryResultType } from "@reintersect/database/zero";
import type { queries } from "@reintersect/zero";
import type { JSONContent } from "@tiptap/core";
import type { ZeroVirtualListController } from "$lib/components/zero";

export type ConversationEvent = NonNullable<
  QueryResultType<typeof queries.events.conversationEvents>
>[number];

export type ConversationListController = ZeroVirtualListController<
  ConversationEvent,
  { id: string; sortPath: string }
>;

export interface ThreadFollowRequest {
  postId: string;
  targetId: string | null;
  interaction: number;
  started: boolean;
  waitingAfter?: string;
}

export interface SentReplyNotice {
  id: string;
  postId: string;
  targetId: string | null;
}

export type DecisionRevisionRecord = NonNullable<QueryResultType<typeof queries.decisions.byId>>;

export type DecisionRevisionState =
  | { kind: "loading" | "error" | "unavailable" }
  | {
      kind: "ready";
      decision: DecisionRevisionRecord;
      currentDecisionId: string | null;
      supersededAt: number | null;
      status: "current" | "superseded" | "removed";
    };

export type ConversationEventReply = NonNullable<ConversationEvent["reply"]>;

export type FiledReply = ConversationEventReply & { readonly postId: string };

export const isFiledReply = (reply: ConversationEventReply): reply is FiledReply =>
  reply.postId !== null;

export type DecisionPost = NonNullable<QueryResultType<typeof queries.posts.thisPost>>;

type DecisionRunQueryRecord = NonNullable<DecisionPost["latestDecisionRun"]>;
type PublishedDecisionQueryRecord = NonNullable<DecisionPost["currentDecision"]>;
type PublishedDecisionSourceRun = NonNullable<PublishedDecisionQueryRecord["sourceRun"]>;

type WithResolutionNote<Run> = Omit<Run, "resolutionNote"> & {
  resolutionNote: JSONContent | null;
};

export type DecisionRunRecord = WithResolutionNote<DecisionRunQueryRecord>;

export type PublishedDecisionRecord = Omit<PublishedDecisionQueryRecord, "sourceRun"> & {
  sourceRun: WithResolutionNote<PublishedDecisionSourceRun> | null;
};

export const asDecisionRunRecord = (run: DecisionPost["latestDecisionRun"]) =>
  (run ?? null) as DecisionRunRecord | null;

export const asPublishedDecisionRecord = (decision: DecisionPost["currentDecision"]) =>
  (decision ?? null) as PublishedDecisionRecord | null;

export interface DecisionRemovalTarget {
  expectedDecisionId: string | null;
  expectedDecisionRunId: string | null;
}

export type DecisionResolution =
  | { mode: "resolve"; resolutionNote?: JSONContent }
  | { mode: "reply_and_resolve"; replyId: string };

export interface UnreadReplyRef {
  eventId: string;
  sortPath: string;
  replyId: string;
  parentReplyId: string | null;
  createdAt: number;
}

export interface PostReadBaseline {
  postTime: number;
  threadTimes: ReadonlyMap<string, number>;
}

export interface PostUnreadStateOptions {
  ready: boolean;
  refs: readonly UnreadReplyRef[];
  postTime: number | null | undefined;
  threads: readonly { commentId: string; lastSeenSubreplyTime: number | null }[];
  viewport: { first: { sortPath: string }; last: { sortPath: string } } | null;
  viewportPosition: "before" | "inside" | "after" | null;
}

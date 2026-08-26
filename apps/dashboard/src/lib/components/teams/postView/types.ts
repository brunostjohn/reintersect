import type { QueryResultType } from "@reintersect/database/zero";
import type { queries } from "@reintersect/zero";
import type { JSONContent } from "@tiptap/core";

export type ConversationEvent = NonNullable<
  QueryResultType<typeof queries.events.conversationEvents>
>[number];

export type ConversationEventReply = NonNullable<ConversationEvent["reply"]>;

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

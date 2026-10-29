import type { PublicLinkFreshness, PublicLinkSnapshotState, PublicLinkSource } from "./types";
import { Match } from "effect";

const CHAT_EVENTS_PER_TURN = 2;

const AS_OF: PublicLinkFreshness = { tag: "asOf" };

const NEW_VERSION: PublicLinkFreshness = { tag: "newVersion" };

const MOVED_ON: PublicLinkFreshness = { tag: "movedOn" };

const EDITED: PublicLinkFreshness = { tag: "edited" };

const countedFreshness = (
  tag: "newReplies" | "newMessages" | "newThings",
  count: number,
): PublicLinkFreshness => (count > 0 ? { tag, count } : AS_OF);

interface OutcomeFreshnessOptions {
  readonly link: PublicLinkSnapshotState;
  readonly conversation: Extract<PublicLinkSource, { readonly kind: "chatConversation" }>;
}

const outcomeFreshness = ({ link, conversation }: OutcomeFreshnessOptions) =>
  conversation.cardRevision > link.sourceCountAtSnapshot ||
  conversation.phaseChangedAt > link.snapshotAt ||
  conversation.currentDecisionId !== link.decisionId
    ? MOVED_ON
    : AS_OF;

interface PublicLinkFreshnessOptions {
  readonly link: PublicLinkSnapshotState;
  readonly source: PublicLinkSource;
}

export const publicLinkFreshness = ({ link, source }: PublicLinkFreshnessOptions) =>
  Match.value(source).pipe(
    Match.discriminatorsExhaustive("kind")({
      post: ({ replyCount }) =>
        link.includeReplies
          ? countedFreshness("newReplies", replyCount - link.sourceCountAtSnapshot)
          : AS_OF,
      decision: ({ currentDecisionId }) =>
        currentDecisionId === link.decisionId ? AS_OF : NEW_VERSION,
      agentChat: ({ eventCount }) =>
        countedFreshness(
          "newMessages",
          Math.floor((eventCount - link.sourceCountAtSnapshot) / CHAT_EVENTS_PER_TURN),
        ),
      passport: ({ nodeCount }) =>
        countedFreshness("newThings", nodeCount - link.sourceCountAtSnapshot),
      chatMessage: ({ editedAt }) =>
        editedAt !== null && editedAt > link.snapshotAt ? EDITED : AS_OF,
      chatConversation: (conversation) =>
        link.shape === "whole"
          ? countedFreshness("newMessages", conversation.messageCount - link.sourceCountAtSnapshot)
          : outcomeFreshness({ link, conversation }),
      story: ({ docRevision }) => (docRevision > link.sourceCountAtSnapshot ? MOVED_ON : AS_OF),
    }),
  );

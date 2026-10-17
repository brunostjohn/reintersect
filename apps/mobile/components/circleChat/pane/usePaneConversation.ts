import type { QueryResultDetails } from "@reintersect/database/zero";
import { useQuery } from "@reintersect/database/zero/react";
import { queries } from "@reintersect/zero";
import { useEffect, useMemo, useState } from "react";
import { cardDetail } from "@/components/chat/model/cardRows";
import { useViewClock } from "@/components/circleChat/views/shared/useViewClock";
import { useMyMemberId } from "@/lib/member";
import { conversationPublicLinkSource } from "./paneLinks";
import { paneAgreement, paneDecision, paneDecisionBody, paneOpening } from "./paneRows";
import { paneLoadState } from "./paneState";
import { usePaneSectionsSettled } from "./usePaneSectionCounts";

interface PaneConversationOptions {
  readonly teamId: string;
  readonly teamSlug: string;
  readonly postId: string;
}

const PANE_SECTIONS_HOLD_MS = 300;

const settledOf = ({ type }: QueryResultDetails) => type === "complete" || type === "error";

const useSectionsHold = (settled: boolean) => {
  const [released, setReleased] = useState(settled);

  if (settled && !released) setReleased(true);

  useEffect(() => {
    if (released) return;

    const timer = setTimeout(() => setReleased(true), PANE_SECTIONS_HOLD_MS);

    return () => clearTimeout(timer);
  }, [released]);

  return released;
};

const retryOf = (details: QueryResultDetails) =>
  details.type === "error" ? details.retry : undefined;

export const usePaneConversation = ({ teamId, teamSlug, postId }: PaneConversationOptions) => {
  const viewerId = useMyMemberId();
  const [cardRow, cardDetails] = useQuery(queries.circleChat.card({ teamId, postId }));
  const card = cardRow?.id === postId ? cardRow : undefined;
  const cardSettled = settledOf(cardDetails);
  const [referenceRow, referenceDetails] = useQuery(
    cardSettled && card === undefined && queries.posts.reference({ postId }),
  );
  const reference = referenceRow?.id === postId ? referenceRow : undefined;
  const [postRow] = useQuery(queries.posts.thisPost({ postId }));
  const post = postRow?.id === postId ? postRow : undefined;
  const [threadBlocks] = useQuery(queries.hostedBlocks.thread({ postId }));
  const sectionsReleased = useSectionsHold(usePaneSectionsSettled(post));
  const clockRows = useMemo(() => (card === undefined ? [] : [card]), [card]);
  const now = useViewClock(clockRows);

  const loadState = paneLoadState({
    postId,
    card: { value: card, settled: cardSettled, failed: cardDetails.type === "error" },
    post: {
      value: reference,
      settled: settledOf(referenceDetails),
      failed: referenceDetails.type === "error",
    },
  });

  const view = useMemo(() => {
    const context = { viewerId, teamSlug };

    return {
      detail:
        card === undefined || !sectionsReleased ? undefined : cardDetail(card, { ...context, now }),
      opening: paneOpening(card?.post, context),
      decision: paneDecision(card?.post),
      decisionBody: paneDecisionBody(card?.post),
      agreement: paneAgreement(card),
      publicSource: card === undefined ? undefined : conversationPublicLinkSource(card),
    };
  }, [card, sectionsReleased, viewerId, teamSlug, now]);

  const retry = () => {
    retryOf(cardDetails)?.();
    retryOf(referenceDetails)?.();
  };

  return { ...view, loadState, post, threadBlocks, retry };
};

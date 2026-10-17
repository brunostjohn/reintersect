import type { LegendListRef } from "@legendapp/list/react-native";
import type { RefObject } from "react";
import type { ScrollView } from "react-native";
import { useEffect, useRef } from "react";
import { SCROLL_EDGE_CLEARANCE } from "@/components/native/scrollEdge";

export interface ConversationScrollTargetsOptions {
  listRef: RefObject<LegendListRef | null>;
  scrollViewRef: RefObject<ScrollView | null>;
  postId: string;
  replyId: string | undefined;
  decisionId: string | undefined;
  callId: string | undefined;
  currentDecisionId: string | undefined;
  hasTargetEvent: boolean;
  targetIndex: number;
  targetReady: boolean;
  eventCount: number;
  headerHeight: number;
  topInset: number;
}

export const useConversationScrollTargets = ({
  listRef,
  scrollViewRef,
  postId,
  replyId,
  decisionId,
  callId,
  currentDecisionId,
  hasTargetEvent,
  targetIndex,
  targetReady,
  eventCount,
  headerHeight,
  topInset,
}: ConversationScrollTargetsOptions) => {
  const targetScrolled = useRef<string | null>(null);
  const decisionScrolled = useRef<string | null>(null);
  const callScrolled = useRef<string | null>(null);
  const laidOutCount = useRef(-1);
  const scrollTarget = `${postId}:${replyId ?? ""}:${decisionId ?? ""}`;
  const callTarget = `${postId}:${callId ?? ""}`;

  const scrollToPostOffset = (offsetY: number, animated = false) => {
    scrollViewRef.current?.scrollTo({
      animated,
      y: offsetY + topInset - headerHeight - SCROLL_EDGE_CLEARANCE,
    });
  };

  const revealCall = (offsetY: number) => {
    if (callScrolled.current === callTarget || replyId || decisionId || !scrollViewRef.current) {
      return;
    }
    scrollToPostOffset(offsetY);
    callScrolled.current = callTarget;
  };

  const revealDecision = (offsetY: number) => {
    if (decisionScrolled.current === scrollTarget || !decisionId) return;
    if (currentDecisionId !== decisionId || !scrollViewRef.current) return;
    scrollToPostOffset(offsetY);
    decisionScrolled.current = scrollTarget;
  };

  const scrollToReply = () => {
    if (!(hasTargetEvent && targetReady) || targetScrolled.current === scrollTarget) return;
    const list = listRef.current;
    if (!list || eventCount <= targetIndex) return;
    void list.scrollToIndex({
      animated: false,
      index: targetIndex,
      viewOffset: headerHeight + SCROLL_EDGE_CLEARANCE,
      viewPosition: 0,
    });
    targetScrolled.current = scrollTarget;
  };

  const revealReply = () => {
    laidOutCount.current = eventCount;
    scrollToReply();
  };

  useEffect(() => {
    if (laidOutCount.current === eventCount) scrollToReply();
  });

  return {
    revealCall,
    revealDecision,
    revealReply,
    revealPostOffset: (offsetY: number) => scrollToPostOffset(offsetY, true),
  };
};

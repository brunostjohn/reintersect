import type { DecisionPhase } from "@/components/posts/decisionState";
import type { Post } from "@/components/posts/postContext";
import { m } from "@reintersect/copy/messages";
import { useEffect, useRef } from "react";
import { AccessibilityInfo } from "react-native";
import { captureMobileEvent } from "@/lib/analytics";
import { useMyMemberId } from "@/lib/member";

type Decision = NonNullable<Post["currentDecision"]>;

const viewedDecisions = new Set<string>();

interface DecisionViewedOptions {
  decision: Decision | null;
  teamId: string;
}

export const useDecisionViewed = ({ decision, teamId }: DecisionViewedOptions) => {
  const myMemberId = useMyMemberId();

  useEffect(() => {
    if (decision === null) return;
    const key = `${decision.id}:${decision.updatedAt}`;
    if (viewedDecisions.has(key)) return;
    viewedDecisions.add(key);
    captureMobileEvent("decision_viewed", {
      decision_id: decision.id,
      post_id: decision.postId,
      target_circle_id: teamId,
      is_resolver: decision.resolvedById === myMemberId,
      is_participant: decision.participants.some(
        (participant) => participant.memberId === myMemberId,
      ),
      decision_surface: "post",
    });
  }, [decision, myMemberId, teamId]);
};

interface DecisionAnnouncementOptions {
  phase: DecisionPhase;
  decision: Decision | null;
  insufficient: boolean;
}

const failureAnnouncement = (insufficient: boolean) =>
  insufficient ? m.circles_decision_insufficient() : m.circles_decision_failed();

export const useDecisionAnnouncements = ({
  phase,
  decision,
  insufficient,
}: DecisionAnnouncementOptions) => {
  const previous = useRef(phase);
  const title = decision?.titleText;

  useEffect(() => {
    const was = previous.current;
    previous.current = phase;
    if (was !== "running") return;
    if (phase === "failed") {
      AccessibilityInfo.announceForAccessibility(failureAnnouncement(insufficient));
      return;
    }
    if (phase === "decided" && title) AccessibilityInfo.announceForAccessibility(title);
  }, [phase, insufficient, title]);
};

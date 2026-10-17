import type { JSONContent } from "@tiptap/core";
import type { ChatMentionScope } from "@/components/chat/model/mentionScope";
import type { GatedConversation, ShareGateCircle } from "./shareGate";
import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { useZero } from "@reintersect/database/zero/react";
import { getMentionedAgentConversations } from "@reintersect/tiptap/isomorphic/contentHelpers";
import { mutators, queries } from "@reintersect/zero";
import { captureException } from "@sentry/react-native";
import { useRef, useState } from "react";
import { captureMobileEvent } from "@/lib/analytics";
import { useMyMemberId } from "@/lib/member";
import { observeMutation } from "@/lib/optimisticMutation";
import { showToast } from "@/lib/toast";
import { gatedConversations, shareableConversations } from "./shareGate";

interface GateState {
  readonly open: boolean;
  readonly sharing: boolean;
  readonly failed: boolean;
  readonly conversations: ReadonlyArray<GatedConversation>;
}

interface MentionedConversation {
  readonly id: string;
  readonly title: string;
}

const CLOSED: GateState = { open: false, sharing: false, failed: false, conversations: [] };

export const useMentionShareGate = (scope: ChatMentionScope) => {
  const z = useZero();
  const viewerMemberId = useMyMemberId();
  const teamId = scope.kind === "circle" ? scope.teamId : null;
  const [state, setState] = useState(CLOSED);
  const decision = useRef<((proceed: boolean) => void) | null>(null);
  const reviewing = useRef(false);

  const settle = (proceed: boolean) => {
    const resolve = decision.current;
    decision.current = null;
    setState(CLOSED);
    resolve?.(proceed);
  };

  const loadAccess = async (mentions: ReadonlyArray<MentionedConversation>) => {
    const rows = await Promise.all(
      mentions.map(async ({ id, title }) => {
        const conversation = await z.run(queries.ai.conversation({ id }), { type: "complete" });
        if (!conversation) return [];

        return [
          {
            id: conversation.id,
            title: conversation.title ?? title,
            ownerMemberId: conversation.memberId,
            sharedCircleIds: (conversation.sharedWithCircles ?? []).map(
              ({ teamId: circleId }) => circleId,
            ),
          },
        ];
      }),
    );

    return rows.flat();
  };

  const shareWithCircle = async ({ id, missingCircles }: GatedConversation) => {
    const outcomes = await Promise.all(
      missingCircles.map(async (circle) => {
        const outcome = observeMutation(() =>
          z.mutate(
            mutators.ai.addCircleShare({ id: createId(), conversationId: id, teamId: circle.id }),
          ),
        );
        const applied = await outcome.applied;

        if (applied) {
          void outcome.confirmed.then((confirmed) => {
            if (!confirmed) showToast({ kind: "error", title: m.agents_share_update_failed() });
          });
        }

        return applied;
      }),
    );

    return outcomes.every(Boolean);
  };

  const circleOf = async (circleId: string): Promise<ShareGateCircle> => {
    const team = await z.run(queries.circles.byId({ circleId }));

    return {
      kind: "circle",
      id: circleId,
      name: team?.name ?? m.sidebar_chrome_share_gate_circle_unavailable(),
      emoji: team?.emoji ?? null,
    };
  };

  const review = async (content: JSONContent, circleId: string) => {
    const conversations = await loadAccess(getMentionedAgentConversations(content));
    const circle = await circleOf(circleId);
    const blocked = gatedConversations({ circle, conversations, viewerMemberId });
    if (blocked.length === 0) return true;

    setState({ open: true, sharing: false, failed: false, conversations: blocked });

    return await new Promise<boolean>((resolve) => {
      decision.current = resolve;
    });
  };

  const guard = (content: JSONContent, proceed: () => void) => {
    if (teamId === null || getMentionedAgentConversations(content).length === 0) {
      proceed();
      return;
    }
    if (reviewing.current) return;

    reviewing.current = true;
    void review(content, teamId)
      .then((allowed) => {
        if (allowed) proceed();
      })
      .catch(captureException)
      .finally(() => {
        reviewing.current = false;
      });
  };

  const shareAndContinue = async () => {
    if (state.sharing) return;

    const shareable = shareableConversations(state.conversations);
    setState({ ...state, sharing: true, failed: false });
    const outcomes = await Promise.all(shareable.map(shareWithCircle)).catch(() => [false]);

    if (!outcomes.every(Boolean)) {
      setState({ ...state, sharing: false, failed: true });
      return;
    }

    captureMobileEvent("agent_conversation_mention_share_gate_resolved", {
      conversation_count: shareable.length,
      decision: "shared",
      share_surface: "reply",
    });
    settle(true);
  };

  const continueWithoutSharing = () => {
    captureMobileEvent("agent_conversation_mention_share_gate_resolved", {
      conversation_count: state.conversations.length,
      decision: "posted_without_sharing",
      share_surface: "reply",
    });
    settle(true);
  };

  return {
    ...state,
    canShare: shareableConversations(state.conversations).length > 0,
    guard,
    shareAndContinue: () => void shareAndContinue(),
    continueWithoutSharing,
    cancel: () => settle(false),
  };
};

export type MentionShareGate = ReturnType<typeof useMentionShareGate>;

import type { DecisionPost } from "$lib/components/teams/postView/types";
import type { RecapDecisionMode } from "./types";
import { analytics } from "$lib/analytics";
import { isUnpromotedAppConversation } from "$lib/components/teams/apps/appConversation";
import { useDecisionState } from "$lib/components/teams/postView/useDecisionState.svelte";
import { useFeatureFlag, useStartPostDecision } from "$lib/hooks";
import { recapDecisionRow } from "./recapDecision";

interface RecapDecisionOptions {
  readonly callId: string;
  readonly post: DecisionPost | null;
  readonly endedAt: number | null;
  readonly conversationHref: string;
}

export const useRecapDecision = (options: () => RecapDecisionOptions) => {
  const startDecision = useStartPostDecision();
  const decisionsFlag = useFeatureFlag(
    () => "decisions",
    () => ({ inDevValue: true, fallbackValue: false }),
  );
  const decisionState = useDecisionState(() => ({
    currentDecisionId: options().post?.currentDecisionId ?? null,
    latestDecisionRunId: options().post?.latestDecisionRunId ?? null,
    currentDecision: options().post?.currentDecision ?? undefined,
    latestDecisionRun: options().post?.latestDecisionRun ?? undefined,
  }));

  let starting = $state(false);

  const post = $derived(options().post);
  const enabled = $derived(
    post !== null &&
      !isUnpromotedAppConversation(post) &&
      (decisionsFlag.flagValue || decisionState.decided),
  );
  const row = $derived(
    enabled
      ? recapDecisionRow({
          decision: post?.currentDecision ?? null,
          endedAt: options().endedAt,
          pending: starting || decisionState.loading || decisionState.pending,
          conversationHref: options().conversationHref,
        })
      : null,
  );

  const decide = async (mode: RecapDecisionMode) => {
    if (post === null || starting || decisionState.loading || decisionState.pending) return;

    starting = true;
    analytics.capture("call_decision_requested", { call_id: options().callId, mode });

    try {
      await startDecision({
        postId: post.id,
        teamId: post.teamId,
        source: "call_recap",
        isUpdate: decisionState.decided,
        mode: "resolve",
      });
    } finally {
      starting = false;
    }
  };

  return {
    get row() {
      return row;
    },
    decide,
  };
};

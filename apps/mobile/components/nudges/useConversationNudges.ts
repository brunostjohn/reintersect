import type { ConversationNudgeKind } from "@/lib/analytics";
import { useQuery, useZero } from "@reintersect/database/zero/react";
import { isActiveDecisionRunStatus } from "@reintersect/decisions/utils";
import { userDisplayName } from "@reintersect/effect/clientUtils";
import { mutators, queries } from "@reintersect/zero";
import { postCounts } from "@reintersect/zero/helpers";
import { decideNudgeBody, resolveNudge } from "@/components/nudges/nudgeTriggers";
import { usePostExecute } from "@/components/posts/PostExecuteSheet";
import { usePost } from "@/components/posts/postContext";
import { useDecisionRequest, useDecisionsEnabled } from "@/components/posts/useDecisionRequest";
import { captureMobileEvent } from "@/lib/analytics";
import { useMyMemberId } from "@/lib/member";
import { runMutation } from "@/lib/runMutation";

const shownNudges = new Set<string>();

export type ConversationNudges = ReturnType<typeof useConversationNudges>;

export const useConversationNudges = () => {
  const { post } = usePost();
  const z = useZero();
  const myMemberId = useMyMemberId();
  const execute = usePostExecute();
  const decisionsEnabled = useDecisionsEnabled();
  const requestDecision = useDecisionRequest();
  const [resolved, resolvedDetails] = useQuery(queries.decisions.resolvedByMe({ limit: 1 }));
  const [executed, executedDetails] = useQuery(queries.ai.executedByMe({ limit: 1 }));
  const [decisions, decisionsDetails] = useQuery(queries.decisions.anyVisible({ limit: 1 }));
  const [executions, executionsDetails] = useQuery(queries.ai.anyExecuteVisible({ limit: 1 }));
  const [dismissals, dismissalsDetails] = useQuery(
    queries.conversationNudges.dismissalsForPost({ postId: post.id }),
  );
  const [me, meDetails] = useQuery(queries.people.meMember());

  const run = post.latestDecisionRun;
  const { commentCount } = postCounts(post);
  const others = post.topCommenters
    .filter((commenter) => commenter.memberId !== myMemberId)
    .map((commenter) => userDisplayName(commenter.member?.user, ""))
    .filter((name) => name.length > 0);
  const includesMe = post.topCommenters.some((commenter) => commenter.memberId === myMemberId);
  const isDismissed = (kind: ConversationNudgeKind) => dismissals.some((row) => row.nudge === kind);

  const nudge = resolveNudge({
    decisionsEnabled,
    decided: post.currentDecision != null,
    pending: run ? isActiveDecisionRunStatus(run.status) : false,
    failed: run?.status === "failed" || run?.status === "insufficient",
    hasLatestRun: run != null,
    commentCount,
    topCommenterCount: post.topCommenters.length,
    executeEnabled: execute.available,
    hasExecutionOnPost: post.memberAgentConversations.length > 0,
    activationReady: [
      resolvedDetails,
      executedDetails,
      decisionsDetails,
      executionsDetails,
      dismissalsDetails,
      meDetails,
    ].every((details) => details.type === "complete"),
    hasResolvedEver: resolved.length > 0,
    hasExecutedEver: executed.length > 0,
    memberAgeMs: Date.now() - (me?.createdAt ?? Date.now()),
    workspaceHasDecision: decisions.length > 0,
    workspaceHasExecution: executions.length > 0,
    dismissedDecide: isDismissed("decide"),
    dismissedExecute: isDismissed("execute"),
    unpromotedApp: post.appStreamId !== null && post.promotedAt === null,
  });

  const properties = (kind: ConversationNudgeKind) => ({
    nudge: kind,
    post_id: post.id,
    target_circle_id: post.teamId,
    reply_count: commentCount,
    top_commenter_count: post.topCommenters.length,
  });

  const shown = (kind: ConversationNudgeKind) => {
    const key = `${kind}:${post.id}`;
    if (shownNudges.has(key)) return;
    shownNudges.add(key);
    captureMobileEvent("conversation_nudge_shown", properties(kind));
  };

  const decide = () => {
    captureMobileEvent("conversation_nudge_clicked", properties("decide"));
    void requestDecision({ note: "", source: "nudge", mode: "resolve" });
  };

  const startExecute = () => {
    captureMobileEvent("conversation_nudge_clicked", properties("execute"));
    execute.open({ source: "nudge" });
  };

  const dismiss = (kind: ConversationNudgeKind) => {
    captureMobileEvent("conversation_nudge_dismissed", properties(kind));
    runMutation(
      z.mutate(
        mutators.conversationNudges.dismiss({
          postId: post.id,
          nudge: kind,
          dismissedAt: Date.now(),
        }),
      ),
    );
  };

  return {
    nudge,
    body: decideNudgeBody({ names: others, includesMe }),
    shown,
    decide,
    execute: startExecute,
    dismiss,
  };
};

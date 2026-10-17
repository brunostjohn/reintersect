import type { QueryResultType } from "@reintersect/database/zero";
import { m } from "@reintersect/copy/messages";
import { useQuery } from "@reintersect/database/zero/react";
import { AgentBlockFallback, ContentCard } from "@reintersect/tiptap/react-native";
import { queries } from "@reintersect/zero";
import { Match } from "effect";
import { CircleAlert, CircleDashed, CircleSlash, Gavel, History } from "lucide-react-native";
import { useState } from "react";
import { Icon } from "@/components/native/Icon";
import { DecisionRevisionSheet } from "@/components/posts/DecisionRevisionSheet";
import { useMyMemberId } from "@/lib/member";
import { memberDisplayName } from "@/lib/people";
import { AgentBlockNotice } from "./AgentBlockNotice";

type DecisionRun = NonNullable<QueryResultType<typeof queries.decisions.runById>>;

const drafting = (stage: string) => ({
  title: m.circles_agent_decision_block_drafting(),
  subtitle: stage,
  failed: false,
  icon: Gavel,
});

const askedBy = (run: DecisionRun, myMemberId: string) => {
  if (run.requestedByMemberId === null) return m.circles_former_member();
  if (run.requestedByMemberId === myMemberId) return m.common_labels_you().toLocaleLowerCase();
  return memberDisplayName(run.requestedByMember?.user);
};

const decisionRunSummary = (run: DecisionRun, myMemberId: string) =>
  Match.value(run.status).pipe(
    Match.when(Match.is("queued", "gathering"), () =>
      drafting(m.circles_decision_stage_gathering()),
    ),
    Match.when("extracting", () => drafting(m.circles_decision_stage_extracting())),
    Match.when("composing", () => drafting(m.circles_decision_stage_composing())),
    Match.when("publishing", () => drafting(m.circles_agent_decision_block_stage_publishing())),
    Match.when("published", () => ({
      title: run.decision?.titleText ?? m.common_labels_decision(),
      subtitle: m.circles_agent_decision_block_asked_by({ name: askedBy(run, myMemberId) }),
      failed: false,
      icon: Gavel,
    })),
    Match.when("insufficient", () => ({
      title: m.circles_decision_insufficient(),
      subtitle: m.circles_decision_insufficient_reason(),
      failed: false,
      icon: CircleDashed,
    })),
    Match.when("failed", () => ({
      title: m.common_labels_decision(),
      subtitle: m.circles_agent_decision_block_failed_reason(),
      failed: true,
      icon: CircleAlert,
    })),
    Match.when("superseded", () => {
      const cancelled = (run.post?.latestDecisionRunId ?? run.id) === run.id;

      return {
        title: m.common_labels_decision(),
        subtitle: cancelled
          ? m.circles_agent_decision_block_cancelled()
          : m.circles_agent_decision_block_replaced(),
        failed: false,
        icon: cancelled ? CircleSlash : History,
      };
    }),
    Match.exhaustive,
  );

export interface AgentDecisionBlockProps {
  id: string;
}

export const AgentDecisionBlock = ({ id }: AgentDecisionBlockProps) => {
  const myMemberId = useMyMemberId();
  const [run, details] = useQuery(queries.decisions.runById({ runId: id }));
  const [openDecisionId, setOpenDecisionId] = useState<string | null>(null);

  if (!run && details.type === "error") {
    return <AgentBlockNotice reason="error" title={m.circles_agent_decision_block_error()} />;
  }
  if (!run && details.type === "complete") {
    return (
      <AgentBlockNotice reason="unavailable" title={m.circles_agent_decision_block_unavailable()} />
    );
  }
  if (!run) return <AgentBlockFallback kind="decision" />;

  const summary = decisionRunSummary(run, myMemberId);
  const teamId = run.post?.teamId;
  const decisionId = run.status === "published" ? run.resultDecisionId : null;

  return (
    <>
      <ContentCard
        title={summary.title}
        subtitle={summary.subtitle}
        subtitleClassName={summary.failed ? "text-destructive" : undefined}
        subtitleNumberOfLines={3}
        leading={<Icon icon={summary.icon} size={18} />}
        onPress={decisionId && teamId ? () => setOpenDecisionId(decisionId) : undefined}
        followSurface
      />
      {openDecisionId && teamId ? (
        <DecisionRevisionSheet
          decisionId={openDecisionId}
          postId={run.postId}
          teamId={teamId}
          onClose={() => setOpenDecisionId(null)}
          onSelect={setOpenDecisionId}
        />
      ) : null}
    </>
  );
};

import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import type { QueryResultType } from "@reintersect/database/zero";
import { m } from "@reintersect/copy/messages";
import { useQuery } from "@reintersect/database/zero/react";
import { cn, Text } from "@reintersect/ui-react-native";
import { queries } from "@reintersect/zero";
import { conversationTurnState } from "@reintersect/zero/helpers";
import { isGenerationActive } from "@reintersect/zero/mutations";
import { useRouter } from "expo-router";
import { Bot, Check, CircleAlert } from "lucide-react-native";
import { useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { AvatarWrapper } from "@/components/AvatarWrapper";
import { AgentKindChip } from "@/components/agents/AgentKindChip";
import { useRunWaitsOnMember } from "@/components/agents/useRunWaitsOnMember";
import { Blobatar } from "@/components/Blobatar";
import { Icon } from "@/components/native/Icon";
import { PostSectionHeader } from "@/components/posts/PostSectionHeader";
import { usePost } from "@/components/posts/postContext";
import { LedgerRow } from "@/components/posts/resourceLedger";
import { Timestamp } from "@/components/Timestamp";
import { useAgentNoun } from "@/hooks/useAgentNoun";
import { runAwaitsAnswer } from "@/lib/agents/runWaiting";

type Run = QueryResultType<typeof queries.ai.conversationsForPost>[number];
type Phase = "running" | "queued" | "failed" | "awaiting" | "finished";

const ALWAYS_OPEN_BELOW = 3;

const messageOf = (run: Run) =>
  run.assistantMessages[0]?.message as unknown as AgentUIMessage | undefined;

const phaseFor = (run: Run, waitsOnMember: boolean): Phase => {
  const turn = conversationTurnState(run);

  if (waitsOnMember) return "awaiting";
  if (turn.ongoingStreamId !== null) return "running";
  if (isGenerationActive(turn, Date.now())) return "queued";
  if (turn.hasError) return "failed";
  if (runAwaitsAnswer(messageOf(run))) return "awaiting";
  return "finished";
};

const PHASE_LABELS: Record<Phase, () => string> = {
  awaiting: m.circles_run_needs_answer,
  failed: m.common_status_failed,
  finished: m.mobile_conversation_agent_run_finished,
  queued: m.circles_run_starting,
  running: m.common_status_running,
};

const PhaseGlyph = ({ phase }: { phase: Phase }) => {
  if (phase === "running" || phase === "queued") return <ActivityIndicator size="small" />;
  if (phase === "awaiting") {
    return <View className="size-2 rounded-full bg-brand-600 dark:bg-brand-300" />;
  }
  if (phase === "failed") return <Icon icon={CircleAlert} size={14} tone="destructive" />;
  return <Icon icon={Check} size={14} tone="secondary" />;
};

const RunRow = ({ run }: { run: Run }) => {
  const router = useRouter();
  const noun = useAgentNoun();
  const waitsOnMember = useRunWaitsOnMember({ conversationId: run.id, message: messageOf(run) });
  const phase = phaseFor(run, waitsOnMember);
  const title = run.title?.trim() || noun.title;
  const active = phase === "running" || phase === "queued";

  return (
    <LedgerRow
      testID="agentRunCard"
      label={`${title}, ${PHASE_LABELS[phase]()}`}
      role="link"
      leading={<Blobatar id={run.id} size={28} />}
      onPress={() => router.push({ pathname: "/agent/[id]", params: { id: run.id } })}
      trailing={
        <View className="shrink-0 flex-row items-center gap-2">
          <AvatarWrapper memberId={run.memberId ?? undefined} className="size-4" />
          <Timestamp timestamp={run.createdAt} variant="compact" className="text-xs" />
        </View>
      }
    >
      <View className="min-h-6 flex-row items-center gap-1.5 px-2 py-0.5">
        <AgentKindChip agent={run.conversationType} iconOnly />
        <Text
          numberOfLines={1}
          className={cn(
            "min-w-0 flex-1 text-[13px] leading-5",
            active ? "text-muted-foreground" : "text-foreground",
          )}
        >
          {active ? PHASE_LABELS[phase]() : title}
        </Text>
        <PhaseGlyph phase={phase} />
      </View>
    </LedgerRow>
  );
};

export const PostAgentRuns = () => {
  const { post } = usePost();
  const noun = useAgentNoun();
  const [runs] = useQuery(
    queries.ai.conversationsForPost({ postId: post.id, teamId: post.teamId }),
  );
  const [expanded, setExpanded] = useState<boolean | null>(null);
  const attention = runs?.some((run) => {
    const phase = phaseFor(run, false);
    return phase === "running" || phase === "queued" || phase === "awaiting";
  });
  const open = expanded ?? (!!attention || (runs?.length ?? 0) < ALWAYS_OPEN_BELOW);

  if (!runs?.length) return null;

  return (
    <View testID="agentRunsBlock" className="-mt-2 px-4">
      <PostSectionHeader
        testID="agentRunsToggle"
        icon={Bot}
        title={runs.length > 1 ? `${noun.titlePlural} (${runs.length})` : noun.titlePlural}
        open={open}
        onToggle={() => setExpanded(!open)}
      />
      {open ? (
        <View className="gap-1.5 pt-1">
          {runs.map((run) => (
            <RunRow key={run.id} run={run} />
          ))}
        </View>
      ) : null}
    </View>
  );
};

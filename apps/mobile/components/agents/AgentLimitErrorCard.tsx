import type { AgentErrorData } from "@reintersect/background-jobs/ai";
import { m } from "@reintersect/copy/messages";
import { useQuery, useZero } from "@reintersect/database/zero/react";
import { mutators, queries } from "@reintersect/zero";
import { Option } from "effect";
import { useEffect } from "react";
import { AgentErrorCard } from "@/components/agents/AgentErrorCard";
import { accountReadyFor, nextAccountTick } from "@/lib/agents/agentErrorPresentation";
import { useRowOwnedState } from "@/lib/lists/listRowKey";
import { runMutation } from "@/lib/runMutation";

interface AgentLimitErrorCardProps {
  data: AgentErrorData;
  conversationId: string;
  messageId: string;
  onRetry?: () => Promise<void>;
}

export const AgentLimitErrorCard = ({
  data,
  conversationId,
  messageId,
  onRetry,
}: AgentLimitErrorCardProps) => {
  const zero = useZero();
  const [accounts, details] = useQuery(queries.ai.modelProviders({}));
  const [nowMs, setNowMs] = useRowOwnedState(Date.now());
  const accountsKnown = accounts.length > 0 || details.type === "complete";
  const clock = { provider: data.provider, accounts, nowMs };
  const accountReady = !accountsKnown || accountReadyFor(clock);

  useEffect(() => {
    const tick = nextAccountTick({ provider: data.provider, accounts, nowMs });

    if (Option.isNone(tick)) return;

    const timer = setTimeout(() => setNowMs(Date.now()), tick.value);

    return () => clearTimeout(timer);
  }, [accounts, data.provider, nowMs, setNowMs]);

  const resume = () => {
    runMutation(
      zero.mutate(
        mutators.ai.resumeWhenAvailable({ conversationId, assistantMessageId: messageId }),
      ),
      { title: m.agents_errors_resume_failed() },
    );
    return Promise.resolve();
  };

  return (
    <AgentErrorCard
      data={data}
      accountReady={accountReady}
      onRetry={onRetry}
      onResumeWhenAvailable={onRetry ? resume : undefined}
    />
  );
};

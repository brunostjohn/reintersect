import type { AgentErrorData } from "@reintersect/background-jobs/ai";
import { m } from "@reintersect/copy/messages";
import { useQuery, useZero } from "@reintersect/database/zero/react";
import { mutators, queries } from "@reintersect/zero";
import { captureException } from "@sentry/react-native";
import { Option } from "effect";
import { useEffect, useState } from "react";
import { AgentErrorCard } from "@/components/agents/AgentErrorCard";
import { accountReadyFor, nextAccountTick } from "@/lib/agents/agentErrorPresentation";
import { awaitAgentMutation } from "@/lib/agents/mutation";
import { showToast } from "@/lib/toast";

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
  const [nowMs, setNowMs] = useState(Date.now);
  const accountsKnown = accounts.length > 0 || details.type === "complete";
  const clock = { provider: data.provider, accounts, nowMs };
  const accountReady = !accountsKnown || accountReadyFor(clock);

  useEffect(() => {
    const tick = nextAccountTick({ provider: data.provider, accounts, nowMs });

    if (Option.isNone(tick)) return;

    const timer = setTimeout(() => setNowMs(Date.now()), tick.value);

    return () => clearTimeout(timer);
  }, [accounts, data.provider, nowMs]);

  const resume = async () => {
    try {
      await awaitAgentMutation(
        zero.mutate(
          mutators.ai.resumeWhenAvailable({ conversationId, assistantMessageId: messageId }),
        ),
      );
    } catch (error) {
      captureException(error);
      showToast({ title: m.agents_errors_resume_failed(), kind: "error" });
    }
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

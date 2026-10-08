import { useZero } from "@reintersect/database/zero/react";
import { mutators } from "@reintersect/zero";
import { captureException } from "@sentry/react-native";
import { useEffect, useRef } from "react";
import { awaitAgentMutation } from "@/lib/agents/mutation";
import { hasLegacyReply, type LegacyReplyEvent } from "@/lib/agents/transcriptUpgrade";

interface TranscriptUpgradeOptions {
  conversationId: string;
  events: readonly LegacyReplyEvent[];
  settled: boolean;
}

export const useTranscriptUpgrade = ({
  conversationId,
  events,
  settled,
}: TranscriptUpgradeOptions) => {
  const zero = useZero();
  const requested = useRef(new Set<string>());
  const legacy = hasLegacyReply(events);

  useEffect(() => {
    if (!(conversationId && settled && legacy) || requested.current.has(conversationId)) return;
    requested.current.add(conversationId);
    void awaitAgentMutation(zero.mutate(mutators.ai.upgradeTranscripts({ conversationId }))).catch(
      captureException,
    );
  }, [conversationId, settled, legacy, zero]);
};

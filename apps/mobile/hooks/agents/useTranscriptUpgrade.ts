import { useZero } from "@reintersect/database/zero/react";
import { mutators } from "@reintersect/zero";
import { useEffect, useRef } from "react";
import { hasLegacyReply, type LegacyReplyEvent } from "@/lib/agents/transcriptUpgrade";
import { runMutation } from "@/lib/runMutation";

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
    runMutation(zero.mutate(mutators.ai.upgradeTranscripts({ conversationId })), { silent: true });
  }, [conversationId, settled, legacy, zero]);
};

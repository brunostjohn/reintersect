import type { MentionSuggestionItem, SearchableMentionable } from "@reintersect/tiptap/isomorphic";
import type { ChatMentionSurface } from "@/components/chat/model/mentionScope";
import type { AgentProviderBlock } from "@/hooks/agents/useAgentModelProviderGate";
import { m } from "@reintersect/copy/messages";
import { useQuery } from "@reintersect/database/zero/react";
import { CIRCLE_AGENT_FLAG } from "@reintersect/effect/schema";
import { REINTERSECT_MENTION_ID, REINTERSECT_MENTION_TEXT } from "@reintersect/tiptap/isomorphic";
import { queries } from "@reintersect/zero";
import { useFeatureFlagResult } from "posthog-react-native";
import { resolveAgentModelProviderGate } from "@/hooks/agents/useAgentModelProviderGate";
import { useAgentNoun } from "@/hooks/useAgentNoun";
import { captureMobileEvent } from "@/lib/analytics";
import { dev } from "@/lib/constants";
import { posthog } from "@/lib/posthog";

export type ReintersectMentionSurface = "conversation" | "reply" | ChatMentionSurface;

const subtitleFor = (blockedBy: AgentProviderBlock | null) => {
  if (blockedBy === "none") return m.mentions_reintersect_subtitle_no_model();
  if (blockedBy === "stale") return m.mentions_reintersect_subtitle_stale();
  return m.mentions_reintersect_subtitle();
};

interface ReintersectMentionOptions {
  readonly surface: ReintersectMentionSurface | undefined;
  readonly armed: boolean;
}

export const useReintersectMention = ({ surface, armed }: ReintersectMentionOptions) => {
  const flag = useFeatureFlagResult(CIRCLE_AGENT_FLAG, posthog);
  const enabled = surface !== undefined && (dev || (flag?.variant ?? flag?.enabled) === true);
  const [providers, providerDetails] = useQuery(armed && enabled && queries.ai.modelProviders({}));
  const noun = useAgentNoun();
  const blockedBy = resolveAgentModelProviderGate({
    rows: providers,
    status: providerDetails?.type ?? "unknown",
  });
  const item: MentionSuggestionItem = {
    id: REINTERSECT_MENTION_ID,
    subtitle: subtitleFor(blockedBy),
    text: REINTERSECT_MENTION_TEXT,
    type: "reintersect",
  };
  const keywords = [item.text, noun.lower, noun.lowerPlural];

  const pinned = (query: string, typeFilter: SearchableMentionable | null) => {
    if (!enabled || typeFilter !== null) return [];
    const needle = query.trim().toLocaleLowerCase();
    return keywords.some((keyword) => keyword.toLocaleLowerCase().startsWith(needle)) ? [item] : [];
  };

  const onInserted = () => {
    if (surface === undefined) return;
    captureMobileEvent("reintersect_mention_inserted", {
      mention_surface: surface,
      editing: false,
      method: "picked",
      model_ready: blockedBy === null,
    });
  };

  return { onInserted, pinned };
};

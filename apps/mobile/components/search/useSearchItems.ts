import type { CallHit, OpenHandlers, RecordSearchSelection } from "@/components/search/types";
import type { SearchPrefetch } from "@/components/search/useSearchPrefetch";
import type { SearchScope, SearchSections } from "@/lib/meilisearch/types";
import { useRouter } from "expo-router";
import { useState } from "react";
import { useCallsEnabled } from "@/components/calls/useCallsEnabled";
import {
  useCircleChatIntentById,
  useDmChatIntent,
} from "@/components/circleChat/useCircleChatIntent";
import { recapParams } from "@/components/search/CallResults";
import { searchResultItems } from "@/components/search/searchItems";
import { useAgentNoun } from "@/hooks/useAgentNoun";

export interface SearchRowContextOptions {
  readonly open: OpenHandlers;
  readonly recordSearch: (selection: RecordSearchSelection) => void;
  readonly onShowAllPeople: (signature: string) => void;
  readonly query: string;
  readonly scope: SearchScope;
  readonly agents: boolean;
  readonly onRetry: () => void;
  readonly prefetch: Pick<SearchPrefetch, "memberships" | "preloadConversation" | "preloadAgent">;
}

export const useSearchRowContext = ({ prefetch, ...options }: SearchRowContextOptions) => {
  const router = useRouter();
  const callsEnabled = useCallsEnabled();
  const agentNoun = useAgentNoun();
  const preloadCircle = useCircleChatIntentById();
  const preloadPerson = useDmChatIntent();
  const teams = prefetch.memberships.flatMap(({ team }) => (team ? [team] : []));

  return {
    ...options,
    preloadCircle,
    preloadPerson,
    preloadConversation: prefetch.preloadConversation,
    preloadAgent: prefetch.preloadAgent,
    agentTitle: agentNoun.title,
    circlesById: new Map(teams.map(({ id, emoji, name }) => [id, { emoji, name }] as const)),
    circleNamesBySlug: new Map(teams.map(({ slug, name }) => [slug, name] as const)),
    openRecap: callsEnabled
      ? (hit: CallHit) =>
          router.push({ pathname: "/call/[callId]/summary", params: recapParams(hit) })
      : undefined,
    openMirror: (hit: CallHit) =>
      router.push({
        pathname: "/conversation/[id]",
        params: { call: hit.callId, id: hit.postId },
      }),
  };
};

export const useSearchResultItems = (sections: SearchSections) => {
  const agentNoun = useAgentNoun();
  const [expandedPeople, setExpandedPeople] = useState<string | null>(null);

  return {
    items: searchResultItems({
      sections,
      expandedPeople,
      agentChatsTitle: agentNoun.titlePlural,
    }),
    showAllPeople: setExpandedPeople,
  };
};

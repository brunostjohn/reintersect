import type { SearchHitItem, SearchRowContext } from "@/components/search/types";
import { m } from "@reintersect/copy/messages";
import { Gavel, Globe } from "lucide-react-native";
import { Blobatar } from "@/components/Blobatar";
import { Icon } from "@/components/native/Icon";
import { fromEpochSeconds, joinContext, shortDate } from "@/components/search/format";
import { SearchRow } from "@/components/search/SearchRow";
import { highlightTokens, matchedSnippet } from "@/lib/meilisearch/highlight";
import { agentSeeds, rememberConversationCircle } from "@/lib/routeSeeds";

interface DecisionResultRowProps {
  item: Extract<SearchHitItem, { kind: "decision" }>;
  context: SearchRowContext;
}

export const DecisionResultRow = ({ item: { hit }, context }: DecisionResultRowProps) => (
  <SearchRow
    title={highlightTokens({ text: hit.title, matches: hit._matchesPosition?.title })}
    snippet={
      matchedSnippet(hit, ["summary", "context"]) ??
      (hit.summary ? highlightTokens({ text: hit.summary }) : undefined)
    }
    subtitle={
      hit.circle
        ? m.palette_row_decision_in_circle({ circleName: hit.circle.name })
        : m.common_labels_decision()
    }
    leading={<Icon icon={Gavel} />}
    onPress={() => {
      context.recordSearch({ type: "decision", postId: hit.postId, decisionId: hit.id });
      if (hit.circle !== undefined) rememberConversationCircle(hit.postId, hit.circle);
      context.open.openDecision(hit.postId, hit.id);
    }}
    onPressIn={() => context.preloadConversation({ postId: hit.postId, teamId: hit.teamId })}
  />
);

interface LinkResultRowProps {
  item: Extract<SearchHitItem, { kind: "link" }>;
  context: SearchRowContext;
}

export const LinkResultRow = ({ item: { hit }, context }: LinkResultRowProps) => (
  <SearchRow
    title={highlightTokens({
      text: hit.title || hit.host,
      matches: hit.title ? hit._matchesPosition?.title : undefined,
    })}
    snippet={matchedSnippet(hit, ["description", "excerpt"])}
    subtitle={hit.siteName || hit.host}
    leading={<Icon icon={Globe} />}
    onPress={() => {
      context.recordSearch({ type: "link" });
      context.open.openLink(hit.url);
    }}
  />
);

interface AgentChatResultRowProps {
  item: Extract<SearchHitItem, { kind: "agentChat" }>;
  context: SearchRowContext;
}

export const AgentChatResultRow = ({ item: { hit }, context }: AgentChatResultRowProps) => (
  <SearchRow
    title={highlightTokens({
      text: hit.title || m.palette_untitled_agent_chat(),
      matches: hit.title ? hit._matchesPosition?.title : undefined,
    })}
    snippet={
      matchedSnippet(hit, ["summary"]) ??
      (hit.summary ? highlightTokens({ text: hit.summary }) : undefined)
    }
    subtitle={joinContext([
      m.palette_row_agent_chat_context({ nounTitle: context.agentTitle }),
      hit.updatedAt ? shortDate(fromEpochSeconds(hit.updatedAt)) : undefined,
    ])}
    leading={<Blobatar id={hit.id} size={28} />}
    onPress={() => {
      context.recordSearch({ type: "agent_conversation", agentConversationId: hit.id });
      agentSeeds.remember(hit.id, { title: hit.title || null });
      context.open.openAgent(hit.id);
    }}
    onPressIn={() => context.preloadAgent(hit.id)}
  />
);

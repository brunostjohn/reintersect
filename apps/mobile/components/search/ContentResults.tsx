import type { SearchResultsProps } from "@/components/search/types";
import { m } from "@reintersect/copy/messages";
import { Gavel, Globe } from "lucide-react-native";
import { Blobatar } from "@/components/Blobatar";
import { Icon } from "@/components/native/Icon";
import { fromEpochSeconds, joinContext, shortDate } from "@/components/search/format";
import { SearchRow } from "@/components/search/SearchRow";
import { SearchSection } from "@/components/search/SearchSection";
import { useAgentNoun } from "@/hooks/useAgentNoun";
import { highlightTokens, matchedSnippet } from "@/lib/meilisearch/highlight";

export const DecisionResults = ({ sections, open, recordSearch }: SearchResultsProps) => {
  const { decisions } = sections;
  if (decisions.length === 0) return null;

  return (
    <SearchSection title={m.palette_category_decisions()}>
      {decisions.map((hit) => (
        <SearchRow
          key={hit.id}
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
            recordSearch({ type: "decision", postId: hit.postId, decisionId: hit.id });
            open.openDecision(hit.postId, hit.id);
          }}
        />
      ))}
    </SearchSection>
  );
};

export const LinkResults = ({ sections, open, recordSearch }: SearchResultsProps) => {
  const { links } = sections;
  if (links.length === 0) return null;

  return (
    <SearchSection title={m.palette_category_links()}>
      {links.map((hit) => (
        <SearchRow
          key={hit.id}
          title={highlightTokens({
            text: hit.title || hit.host,
            matches: hit.title ? hit._matchesPosition?.title : undefined,
          })}
          snippet={matchedSnippet(hit, ["description", "excerpt"])}
          subtitle={hit.siteName || hit.host}
          leading={<Icon icon={Globe} />}
          onPress={() => {
            recordSearch({ type: "link" });
            open.openLink(hit.url);
          }}
        />
      ))}
    </SearchSection>
  );
};

export const AgentChatResults = ({ sections, open, recordSearch }: SearchResultsProps) => {
  const agentNoun = useAgentNoun();
  const chats = sections.agentConversations;
  if (chats.length === 0) return null;

  return (
    <SearchSection title={agentNoun.titlePlural}>
      {chats.map((hit) => (
        <SearchRow
          key={hit.id}
          title={highlightTokens({
            text: hit.title || m.palette_untitled_agent_chat(),
            matches: hit.title ? hit._matchesPosition?.title : undefined,
          })}
          snippet={
            matchedSnippet(hit, ["summary"]) ??
            (hit.summary ? highlightTokens({ text: hit.summary }) : undefined)
          }
          subtitle={joinContext([
            m.palette_row_agent_chat_context({ nounTitle: agentNoun.title }),
            hit.updatedAt ? shortDate(fromEpochSeconds(hit.updatedAt)) : undefined,
          ])}
          leading={<Blobatar id={hit.id} size={28} />}
          onPress={() => {
            recordSearch({ type: "agent_conversation", agentConversationId: hit.id });
            open.openAgent(hit.id);
          }}
        />
      ))}
    </SearchSection>
  );
};

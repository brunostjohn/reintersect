import type { SearchAnswer } from "@reintersect/backend/schema";
import type { Citation, PositionedCitation } from "@/components/search/SearchAnswerSources";
import { m } from "@reintersect/copy/messages";
import { Button, Text } from "@reintersect/ui-react-native";
import { Array } from "effect";
import { useRouter } from "expo-router";
import { MessageSquareText } from "lucide-react-native";
import { useEffect, useRef } from "react";
import { View } from "react-native";
import { useOpenAgentLink } from "@/components/agents/AgentLink";
import { AgentMarkdown } from "@/components/agents/AgentMarkdown";
import { Icon } from "@/components/native/Icon";
import { AnswerDecisionRow, AnswerSourceList } from "@/components/search/SearchAnswerSources";
import { captureMobileEvent } from "@/lib/analytics";

type DecisionCitation = Extract<Citation, { kind: "decision" }>;

const countOf = (citations: readonly Citation[], kind: Citation["kind"]) =>
  citations.filter((citation) => citation.kind === kind).length;

const isDecision = (item: PositionedCitation): item is PositionedCitation<DecisionCitation> =>
  item.citation.kind === "decision";

const useAnswerShown = (answer: SearchAnswer | undefined, query: string) => {
  const captured = useRef(new Set<string>());

  useEffect(() => {
    if (answer === undefined || captured.current.has(query)) return;
    captured.current.add(query);
    captureMobileEvent("search_answer_shown", {
      query_length: query.length,
      search_surface: "palette",
      citation_count: answer.citations.length,
      memory_citation_count: countOf(answer.citations, "memory"),
      conversation_citation_count: countOf(answer.citations, "conversation"),
      link_citation_count: countOf(answer.citations, "link"),
      latency_ms: answer.latencyMs,
      model_provider: answer.modelProvider,
      prompt_version: answer.promptVersion,
    });
  }, [answer, query]);
};

interface AnswerHeaderProps {
  sourceCount: number;
}

const AnswerHeader = ({ sourceCount }: AnswerHeaderProps) => (
  <View className="flex-row items-center justify-between gap-3">
    <View className="flex-row items-center gap-1.5">
      <Icon icon={MessageSquareText} size={14} tone="secondary" />
      <Text
        accessibilityRole="header"
        className="font-medium text-caption1 text-muted-foreground uppercase tracking-wide"
      >
        {m.palette_answer_heading()}
      </Text>
    </View>
    {sourceCount > 0 ? (
      <Text className="text-caption1 text-muted-foreground tabular-nums">
        {m.palette_answer_source_count({ count: sourceCount })}
      </Text>
    ) : null}
  </View>
);

export interface SearchAnswerCardProps {
  answer: SearchAnswer | undefined;
  failed: boolean;
  query: string;
  onRetry: () => void;
}

export const SearchAnswerCard = ({ answer, failed, query, onRetry }: SearchAnswerCardProps) => {
  const router = useRouter();
  const openLink = useOpenAgentLink();
  useAnswerShown(answer, query);

  if (answer === undefined && !failed) return null;

  const items = (answer?.citations ?? []).map((citation, position) => ({ citation, position }));
  const [sources, decisions] = Array.partition(items, isDecision);

  const openSource = ({ citation, position }: PositionedCitation) => {
    captureMobileEvent("search_answer_clicked", {
      citation_kind: citation.kind,
      position,
      query_length: query.length,
      search_surface: "palette",
    });
    if (citation.kind === "decision") {
      router.push({
        pathname: "/conversation/[id]",
        params: { id: citation.postId, decisionId: citation.decisionId },
      });
      return;
    }
    if (citation.kind === "link") {
      openLink(citation.url);
      return;
    }
    if (citation.permalink) openLink(citation.permalink);
  };

  return (
    <View
      testID="searchAnswerCard"
      className="mx-4 mt-3 rounded-2xl border border-border bg-muted/30 px-4 py-3.5"
      style={{ borderCurve: "continuous" }}
    >
      <AnswerHeader sourceCount={items.length} />
      {answer === undefined ? (
        <View className="mt-2 flex-row flex-wrap items-center gap-3">
          <Text className="text-[15px] text-muted-foreground leading-5">
            {m.palette_answer_failed()}
          </Text>
          <Button size="sm" variant="outline" onPress={onRetry}>
            <Text>{m.common_actions_try_again()}</Text>
          </Button>
        </View>
      ) : (
        <>
          <View className="mt-1">
            <AgentMarkdown content={answer.answer} />
          </View>
          {decisions.map((item) => (
            <AnswerDecisionRow key={item.citation.decisionId} item={item} onOpen={openSource} />
          ))}
          {sources.length > 0 ? <AnswerSourceList sources={sources} onOpen={openSource} /> : null}
        </>
      )}
    </View>
  );
};

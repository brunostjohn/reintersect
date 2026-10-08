import type { SearchAnswer } from "@reintersect/backend/schema";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { Match } from "effect";
import { Brain, ChevronRight, Gavel, Globe, MessageCircle, Phone } from "lucide-react-native";
import { Fragment } from "react";
import { Pressable, View } from "react-native";
import { Icon } from "@/components/native/Icon";
import { joinContext, shortDate } from "@/components/search/format";

export type Citation = SearchAnswer["citations"][number];
type MemoryCitation = Extract<Citation, { kind: "memory" }>;
type DecisionCitation = Extract<Citation, { kind: "decision" }>;

export interface PositionedCitation<T extends Citation = Citation> {
  citation: T;
  position: number;
}

const MEMORY_KIND_LABELS: Record<MemoryCitation["memoryKind"], () => string> = {
  commitment: m.palette_answer_memory_kind_commitment,
  decision: m.common_labels_decision,
  knowledge: m.palette_answer_memory_kind_knowledge,
  personal: m.palette_answer_memory_kind_personal,
  preference: m.palette_answer_memory_kind_preference,
  profile: m.common_labels_profile,
  work_state: m.palette_answer_memory_kind_work_state,
};

const isCallCitation = (citation: Citation) =>
  (citation.kind === "memory" && citation.sourceKind === "call") ||
  (citation.kind === "conversation" && citation.conversationKind === "call");

export const citationTitle = (citation: Citation) =>
  citation.kind === "memory"
    ? (citation.sourceLabel ?? m.palette_answer_memory_source_fallback())
    : citation.title;

export const citationLinked = (citation: Citation) =>
  citation.kind === "decision" || citation.kind === "link" || Boolean(citation.permalink);

const sourceIcon = (citation: Citation) => {
  if (isCallCitation(citation)) return Phone;
  return Match.value(citation.kind).pipe(
    Match.when("memory", () => Brain),
    Match.when("link", () => Globe),
    Match.when("decision", () => Gavel),
    Match.orElse(() => MessageCircle),
  );
};

const sourceText = (citation: Citation) =>
  Match.value(citation).pipe(
    Match.when({ kind: "memory" }, (memory) => ({
      body: memory.text,
      meta: [
        MEMORY_KIND_LABELS[memory.memoryKind](),
        m.palette_answer_recorded_on({ date: shortDate(memory.recordedOn) }),
        ...(memory.sourceLabel ? [memory.sourceLabel] : []),
      ],
      snippet: undefined,
    })),
    Match.when({ kind: "conversation" }, (conversation) => ({
      body: conversation.title,
      meta: [
        isCallCitation(conversation)
          ? m.palette_answer_source_call()
          : m.palette_answer_source_conversation(),
        shortDate(conversation.date),
      ],
      snippet: conversation.snippet || undefined,
    })),
    Match.when({ kind: "link" }, (link) => ({
      body: link.title,
      meta: [m.palette_answer_link_citation_site({ siteName: link.siteName })],
      snippet: link.snippet,
    })),
    Match.when({ kind: "decision" }, (decision) => ({
      body: decision.title,
      meta: [m.common_labels_decision()],
      snippet: undefined,
    })),
    Match.exhaustive,
  );

interface SourceRowProps {
  item: PositionedCitation;
  onOpen: (item: PositionedCitation) => void;
}

const SourceRow = ({ item, onOpen }: SourceRowProps) => {
  const { citation } = item;
  const linked = citationLinked(citation);
  const text = sourceText(citation);
  const title = citationTitle(citation);

  return (
    <Pressable
      accessibilityRole={linked ? "link" : "text"}
      accessibilityLabel={linked ? m.palette_answer_open_source({ title }) : title}
      disabled={!linked}
      onPress={() => onOpen(item)}
      className="-mx-2 flex-row items-start gap-2.5 rounded-xl px-2 py-2.5 active:bg-accent"
      style={{ borderCurve: "continuous" }}
    >
      <View className="pt-0.5">
        <Icon icon={sourceIcon(citation)} size={16} tone="secondary" />
      </View>
      <View className="min-w-0 flex-1">
        <Text numberOfLines={3} className="text-foreground text-subhead">
          {text.body}
        </Text>
        <Text numberOfLines={1} className="mt-0.5 text-footnote text-muted-foreground">
          {joinContext(text.meta)}
        </Text>
        {text.snippet === undefined ? null : (
          <Text numberOfLines={2} className="mt-1 text-footnote text-muted-foreground">
            {text.snippet}
          </Text>
        )}
      </View>
      {linked ? (
        <View className="pt-0.5">
          <Icon icon={ChevronRight} size={16} tone="tertiary" />
        </View>
      ) : null}
    </Pressable>
  );
};

interface DecisionRowProps {
  item: PositionedCitation<DecisionCitation>;
  onOpen: (item: PositionedCitation) => void;
}

export const AnswerDecisionRow = ({ item, onOpen }: DecisionRowProps) => (
  <Pressable
    accessibilityRole="link"
    accessibilityLabel={m.palette_answer_open_decision_conversation({ title: item.citation.title })}
    onPress={() => onOpen(item)}
    className="mt-3 flex-row items-center gap-3 rounded-xl border border-border px-3 py-3 active:bg-accent"
    style={{ borderCurve: "continuous" }}
  >
    <Icon icon={Gavel} size={18} />
    <View className="min-w-0 flex-1">
      <Text numberOfLines={2} className="font-medium text-subhead">
        {item.citation.title}
      </Text>
      <Text className="mt-0.5 text-footnote text-muted-foreground">
        {m.common_labels_decision()}
      </Text>
    </View>
    <Icon icon={ChevronRight} size={16} tone="tertiary" />
  </Pressable>
);

export interface AnswerSourceListProps {
  sources: readonly PositionedCitation[];
  onOpen: (item: PositionedCitation) => void;
}

export const AnswerSourceList = ({ sources, onOpen }: AnswerSourceListProps) => (
  <View accessibilityLabel={m.palette_answer_sources_heading()} className="mt-3">
    <Text accessibilityRole="header" className="font-medium text-caption1 text-muted-foreground">
      {m.palette_answer_sources_heading()}
    </Text>
    <View className="mt-1">
      {sources.map((item, index) => (
        <Fragment key={`${item.citation.kind}-${item.position}`}>
          {index > 0 ? <View className="h-px bg-border" /> : null}
          <SourceRow item={item} onOpen={onOpen} />
        </Fragment>
      ))}
    </View>
  </View>
);

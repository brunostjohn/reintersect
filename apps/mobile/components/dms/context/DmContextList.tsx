import type { ReactElement } from "react";
import type { ContextSectionName, ContextSpacing, DmContextItem } from "./contextItems";
import type { ContextOpen, DmContextSections } from "./types";
import { LegendList } from "@legendapp/list/react-native";
import { m } from "@reintersect/copy/messages";
import { cn } from "@reintersect/ui-react-native";
import { Match } from "effect";
import { useMemo, useState } from "react";
import { View } from "react-native";
import { PromiseWhySheet } from "@/components/chat/extras/PromiseWhySheet";
import { useAgentNoun } from "@/hooks/useAgentNoun";
import { AgentChatRow, CallRow, DecisionRow, WaitingRow } from "./ContextLinkRows";
import { PairMemoryRow, SharedCircleRow } from "./ContextPlainRows";
import { ContextPromiseRow } from "./ContextPromiseRow";
import { ContextSectionHeader, ContextSectionMore, ContextSectionNote } from "./ContextSection";
import { contextItems, toggleSection } from "./contextItems";
import { usePromiseWhy } from "./usePromiseWhy";

const SPACING_CLASS: Record<ContextSpacing, string> = { section: "pt-6", inner: "pt-1", none: "" };

const LIST_CONTENT_STYLE = { paddingBottom: 32 } as const;

const ROW_ESTIMATE = 44;

export interface DmContextListProps {
  readonly header: ReactElement;
  readonly sections: DmContextSections;
  readonly shown: boolean;
  readonly partnerName: string;
  readonly nowMs: number;
  readonly onOpen: ContextOpen;
}

export const DmContextList = ({
  header,
  sections,
  shown,
  partnerName,
  nowMs,
  onOpen,
}: DmContextListProps) => {
  const agentNoun = useAgentNoun();
  const [expanded, setExpanded] = useState<ReadonlySet<ContextSectionName>>(() => new Set());
  const why = usePromiseWhy(sections.promises);
  const items = shown ? contextItems({ sections, expanded }) : [];
  const whyHref = why.citedHref;
  const sectionLabels: Record<ContextSectionName, () => string> = {
    call: m.dm_context_section_call,
    promises: m.dm_context_section_promises,
    waiting: m.dm_context_section_waiting,
    decisions: m.dm_context_section_decisions,
    agentChats: () => m.dm_context_section_agent_chats({ nounTitle: agentNoun.title }),
    circles: m.dm_context_section_circles,
    memory: m.dm_context_section_memory,
  };
  const shared = { partnerName, nowMs, onOpen };
  const rowInputs = useMemo(
    () => ({ nounTitle: agentNoun.title, partnerName, nowMs, onOpen }),
    [agentNoun.title, partnerName, nowMs, onOpen],
  );

  const toggle = (section: ContextSectionName) =>
    setExpanded((current) => toggleSection(current, section));

  const renderBody = (item: DmContextItem) =>
    Match.value(item).pipe(
      Match.discriminatorsExhaustive("kind")({
        header: ({ section, count }) => (
          <ContextSectionHeader name={section} label={sectionLabels[section]()} count={count} />
        ),
        call: ({ call }) => <CallRow call={call} {...shared} />,
        promise: ({ promise }) => (
          <ContextPromiseRow promise={promise} onWhy={why.show} {...shared} />
        ),
        waiting: ({ waiting }) => <WaitingRow waiting={waiting} {...shared} />,
        decision: ({ decision }) => (
          <DecisionRow decision={decision} nowMs={nowMs} onOpen={onOpen} />
        ),
        agentChat: ({ agentChat }) => <AgentChatRow agentChat={agentChat} {...shared} />,
        circle: ({ circle }) => <SharedCircleRow circle={circle} onOpen={onOpen} />,
        memory: ({ memory }) => <PairMemoryRow memory={memory} />,
        more: ({ section, overflow, expanded: open }) => (
          <ContextSectionMore
            name={section}
            overflow={overflow}
            expanded={open}
            onToggle={toggle}
          />
        ),
        note: () => (
          <ContextSectionNote
            text={
              partnerName
                ? m.dm_context_memory_note({ name: partnerName })
                : m.dm_context_memory_note_unnamed()
            }
          />
        ),
      }),
    );

  return (
    <>
      <LegendList
        data={items}
        extraData={rowInputs}
        keyExtractor={(item) => item.key}
        getItemType={(item) => item.kind}
        estimatedItemSize={ROW_ESTIMATE}
        recycleItems
        contentContainerStyle={LIST_CONTENT_STYLE}
        ListHeaderComponent={header}
        renderItem={({ item }) => (
          <View className={cn("px-4", SPACING_CLASS[item.spacing])}>{renderBody(item)}</View>
        )}
        testID="dmContextScroll"
      />
      <PromiseWhySheet
        request={why.request}
        now={nowMs}
        onJump={whyHref === null ? undefined : () => onOpen(whyHref)}
        onDismiss={why.dismiss}
      />
    </>
  );
};

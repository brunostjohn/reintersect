import type { ReactNode } from "react";
import type { ChainRecord } from "@/components/agents/chain/chainFacts";
import type { ChainRow } from "@/lib/agents/chainRows";
import type { TurnSegment } from "@/lib/agents/types";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { useEffect, useState } from "react";
import { Pressable, View } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import { AgentChainItem } from "@/components/agents/AgentChainItem";
import { AgentSubagentGroup } from "@/components/agents/AgentSubagentGroup";
import { ACTIVITY_ICONS } from "@/components/agents/activityIcons";
import { AgentChainHeader } from "@/components/agents/chain/AgentChainHeader";
import { ChainStep } from "@/components/agents/chain/ChainRail";
import { ChainReveal } from "@/components/agents/chain/ChainReveal";
import { chainDisclosureKey, useChainDisclosure } from "@/components/agents/chain/chainDisclosure";
import { useChainItems } from "@/components/agents/chain/useChainItems";
import { useChainLabel } from "@/components/agents/chain/useChainLabel";
import { chainRowSightings } from "@/components/agents/transcript/sightings";
import { Icon } from "@/components/native/Icon";
import { chainRows } from "@/lib/agents/chainRows";

const STEP_FADE_MS = 500;

const rowIsLocal = (row: ChainRow) =>
  row.kind === "item" ? row.item.local : row.members.some(({ item }) => item.local);

export interface AgentChainSegmentProps {
  conversationId: string;
  segment: TurnSegment;
  streaming: boolean;
  harness: boolean;
  live: boolean;
  record: ChainRecord | undefined;
  turnStartedAt: number | undefined;
  first: boolean;
}

interface ChainRowViewProps {
  conversationId: string;
  row: ChainRow;
  live: boolean;
}

const ChainRowView = ({ conversationId, row, live }: ChainRowViewProps) =>
  row.kind === "subagents" ? (
    <AgentSubagentGroup conversationId={conversationId} members={row.members} live={live} />
  ) : (
    <AgentChainItem conversationId={conversationId} item={row.item} view={row.view} live={live} />
  );

interface ChainRowArrivalProps {
  sighting: string;
  fresh: boolean;
  children: ReactNode;
}

const ChainRowArrival = ({ sighting, fresh, children }: ChainRowArrivalProps) => {
  const [arriving] = useState(() => fresh && !chainRowSightings.has(sighting));

  useEffect(() => {
    chainRowSightings.mark(sighting);
  }, [sighting]);

  return (
    <Animated.View entering={arriving ? FadeIn.duration(STEP_FADE_MS) : undefined}>
      {children}
    </Animated.View>
  );
};

const StepsFailed = ({ onRetry }: { onRetry: () => void }) => (
  <View className="min-h-8 flex-row items-center gap-2 py-1.5">
    <Icon icon={ACTIVITY_ICONS.alert} size={16} tone="destructive" />
    <Text className="shrink text-destructive text-subhead">
      {m.agents_activity_chain_steps_load_failed()}
    </Text>
    <Pressable
      accessibilityRole="button"
      hitSlop={8}
      onPress={onRetry}
      className="h-7 justify-center px-2 active:opacity-60"
    >
      <Text className="font-medium text-foreground text-subhead">
        {m.common_actions_try_again()}
      </Text>
    </Pressable>
  </View>
);

export const AgentChainSegment = ({
  conversationId,
  segment,
  streaming,
  harness,
  live,
  record,
  turnStartedAt,
  first,
}: AgentChainSegmentProps) => {
  const active = live && !segment.complete;
  const chainKey = chainDisclosureKey(conversationId, segment.key);
  const disclosure = useChainDisclosure(chainKey, active);
  const { items, open, loading, error } = useChainItems({
    conversationId,
    segment,
    active,
    wantOpen: disclosure.open,
    chainKey,
  });
  const label = useChainLabel({
    segment,
    record,
    active,
    startedAt: record?.startedAt ?? (first ? turnStartedAt : undefined),
  });
  const rows = chainRows(items, { harness, live });
  const hasContent = segment.itemCount > 0 || rows.length > 0;

  if (!(hasContent || segment.complete || active)) return null;
  return (
    <View>
      <AgentChainHeader
        label={label}
        pulsing={(active && !(hasContent && open)) || loading}
        expandable={hasContent}
        open={open}
        busy={loading}
        onToggle={disclosure.toggle}
      />
      {hasContent ? (
        <ChainReveal open={open}>
          <View className="gap-2 pt-1 pb-1">
            {rows.map((row, index) => (
              <ChainRowArrival
                key={row.key}
                sighting={`${chainKey}/${row.key}`}
                fresh={streaming && rowIsLocal(row)}
              >
                <ChainStep continues={index < rows.length - 1}>
                  <ChainRowView conversationId={conversationId} row={row} live={live} />
                </ChainStep>
              </ChainRowArrival>
            ))}
            {error ? <StepsFailed onRetry={error.retry} /> : null}
          </View>
        </ChainReveal>
      ) : null}
    </View>
  );
};

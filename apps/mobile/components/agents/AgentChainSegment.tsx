import type { ChainRow } from "@/lib/agents/chainRows";
import type { TurnChainItem, TurnSegment } from "@/lib/agents/types";
import { useQuery } from "@reintersect/database/zero/react";
import { queries } from "@reintersect/zero";
import { Array } from "effect";
import { useEffect, useRef } from "react";
import { View } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import { AgentChainItem } from "@/components/agents/AgentChainItem";
import { AgentSubagentGroup } from "@/components/agents/AgentSubagentGroup";
import { mergeChainItems, persistedChainItems } from "@/lib/agents/chainItems";
import { chainRows } from "@/lib/agents/chainRows";

const STEP_FADE_MS = 500;

const ITEMS_TTL = "5m";

const NO_ITEMS: readonly TurnChainItem[] = [];

const RESERVED_ROW_CLASS = "h-9";

const rowIsLocal = (row: ChainRow) =>
  row.kind === "item" ? row.item.local : row.members.some(({ item }) => item.local);

interface AgentChainSegmentProps {
  conversationId: string;
  segment: TurnSegment;
  streaming: boolean;
  harness: boolean;
  live: boolean;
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

export const AgentChainSegment = ({
  conversationId,
  segment,
  streaming,
  harness,
  live,
}: AgentChainSegmentProps) => {
  const remote = segment.persisted && segment.itemCount > segment.items.length;
  const [persistedRows, details] = useQuery(
    remote ? queries.ai.chainItems({ conversationId, segmentId: segment.id }) : undefined,
    { ttl: ITEMS_TTL },
  );
  const handedOver = useRef(NO_ITEMS);

  useEffect(() => {
    if (segment.items.length > 0) handedOver.current = segment.items;
  }, [segment.items]);

  const items = mergeChainItems(
    segment.persisted ? handedOver.current : NO_ITEMS,
    persistedChainItems(persistedRows ?? []),
    segment.items,
  );

  const reserved =
    remote && details?.type !== "complete" ? Math.max(0, segment.itemCount - items.length) : 0;
  const rows = chainRows(items, { harness, live });

  if (rows.length === 0 && reserved === 0) return null;
  return (
    <View className="gap-2">
      {rows.map((row) => (
        <Animated.View
          key={row.key}
          entering={streaming && rowIsLocal(row) ? FadeIn.duration(STEP_FADE_MS) : undefined}
        >
          <ChainRowView conversationId={conversationId} row={row} live={live} />
        </Animated.View>
      ))}
      {reserved > 0
        ? Array.makeBy(reserved, (index) => (
            <View key={`reserved-${index}`} className={RESERVED_ROW_CLASS} />
          ))
        : null}
    </View>
  );
};

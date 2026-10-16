import type { MentionSuggestionItem, SearchableMentionable } from "@reintersect/tiptap/isomorphic";
import { m } from "@reintersect/copy/messages";
import { cn, Text } from "@reintersect/ui-react-native";
import { HeaderHeightContext } from "expo-router/react-navigation";
import { Hash } from "lucide-react-native";
import { useContext, useRef, useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { AvatarWrapper } from "@/components/AvatarWrapper";
import { Blobatar } from "@/components/Blobatar";
import { GlassSurface } from "@/components/GlassButton";
import { Icon } from "@/components/native/Icon";
import { SCROLL_EDGE_CLEARANCE } from "@/components/native/scrollEdge";
import { ReintersectMarkAvatar } from "@/components/ReintersectMarkAvatar";

const TYPE_TABS: { label: string; value: SearchableMentionable | null }[] = [
  { label: m.common_labels_all(), value: null },
  { label: m.common_labels_people(), value: "person" },
  { label: m.common_labels_circles(), value: "circle" },
  { label: m.mentions_suggestion_tab_posts(), value: "post" },
];

const TYPE_LABELS: Record<MentionSuggestionItem["type"], string | null> = {
  agentConversation: m.mentions_type_agent_conversation(),
  circle: m.common_labels_circle(),
  person: null,
  post: m.mentions_type_post(),
  reintersect: null,
  app: null,
};

const Leading = ({ candidate }: { candidate: MentionSuggestionItem }) => {
  if (candidate.type === "person") {
    return <AvatarWrapper memberId={candidate.id} className="size-6" />;
  }
  if (candidate.type === "reintersect") {
    return <ReintersectMarkAvatar size={24} />;
  }
  if (candidate.type === "agentConversation") {
    return <Blobatar id={candidate.id} size={28} />;
  }

  return (
    <View className="size-6 items-center justify-center rounded-md bg-muted">
      {candidate.emoji ? (
        <Text className="text-sm">{candidate.emoji}</Text>
      ) : (
        <Icon icon={Hash} size={14} tone="secondary" />
      )}
    </View>
  );
};

export interface MentionSuggestionsProps {
  readonly placement: "above" | "below";
  readonly active: boolean;
  readonly candidates: readonly MentionSuggestionItem[];
  readonly typeFilter: SearchableMentionable | null;
  readonly onChangeTypeFilter: (type: SearchableMentionable | null) => void;
  readonly onSelect: (candidate: MentionSuggestionItem) => void;
}

const GLASS_SHRINK = { flexShrink: 1 };
const CHIP_RADIUS = 16;
const MIN_ABOVE_HEIGHT = 96;
const LIST_MAX_HEIGHT = 192;
const LIST_BOTTOM_PADDING = 4;

const wholeRowsHeight = (heights: readonly number[], limit: number) => {
  const fitted = heights.reduce(
    (total, height) =>
      total.open && total.sum + height <= limit
        ? { open: true, sum: total.sum + height }
        : { open: false, sum: total.sum },
    { open: true, sum: 0 },
  ).sum;
  return fitted > 0 ? fitted + LIST_BOTTOM_PADDING : limit;
};

export const MentionSuggestions = ({
  placement,
  active,
  candidates,
  typeFilter,
  onChangeTypeFilter,
  onSelect,
}: MentionSuggestionsProps) => {
  const headerHeight = useContext(HeaderHeightContext) ?? 0;
  const frameRef = useRef<View>(null);
  const [maxHeight, setMaxHeight] = useState<number>();
  const [tabsHeight, setTabsHeight] = useState(0);
  const [rowHeights, setRowHeights] = useState<Readonly<Record<string, number>>>({});

  const clearHeaderBlur = () => {
    if (placement !== "above") return;
    frameRef.current?.measureInWindow((_x, y, _width, height) => {
      const clearTop = headerHeight + SCROLL_EDGE_CLEARANCE;
      setMaxHeight(Math.max(y + height - clearTop, MIN_ABOVE_HEIGHT));
    });
  };

  if (!active || (candidates.length === 0 && typeFilter === null)) return null;

  const keyOf = (candidate: MentionSuggestionItem) => `${candidate.type}-${candidate.id}`;
  const listLimit =
    placement === "above" && maxHeight !== undefined
      ? Math.min(maxHeight - tabsHeight, LIST_MAX_HEIGHT * 2)
      : LIST_MAX_HEIGHT;
  const measured = candidates.map((candidate) => rowHeights[keyOf(candidate)] ?? 0);
  const listHeight = measured.every((height) => height > 0)
    ? wholeRowsHeight(measured, listLimit - LIST_BOTTOM_PADDING)
    : listLimit;

  return (
    <View
      ref={frameRef}
      onLayout={clearHeaderBlur}
      className={placement === "above" ? "mb-2" : "mt-2 shrink"}
      style={placement === "above" && maxHeight !== undefined ? { maxHeight } : undefined}
    >
      <GlassSurface
        radius={20}
        className="shrink overflow-hidden"
        style={GLASS_SHRINK}
        testID="mentionSuggestions"
      >
        <ScrollView
          horizontal
          onLayout={(event) => setTabsHeight(event.nativeEvent.layout.height)}
          keyboardShouldPersistTaps="always"
          showsHorizontalScrollIndicator={false}
          contentContainerClassName="flex-row items-center gap-1.5 px-2 pt-2 pb-1"
        >
          {TYPE_TABS.map((tab) => {
            const selected = typeFilter === tab.value;
            return (
              <GlassSurface key={tab.label} radius={CHIP_RADIUS}>
                <Pressable
                  testID={`mentionTypeTab-${tab.label}`}
                  onPress={() => onChangeTypeFilter(tab.value)}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  className={cn(
                    "h-8 justify-center rounded-full px-3",
                    selected ? "bg-foreground/10" : "active:bg-foreground/5",
                  )}
                >
                  <Text
                    className={cn(
                      "text-[13px]",
                      selected ? "font-medium text-foreground" : "text-muted-foreground",
                    )}
                  >
                    {tab.label}
                  </Text>
                </Pressable>
              </GlassSurface>
            );
          })}
        </ScrollView>
        <ScrollView
          className="shrink grow-0"
          style={{ maxHeight: listHeight }}
          keyboardShouldPersistTaps="always"
          showsVerticalScrollIndicator={false}
          contentContainerClassName="pb-1"
        >
          {candidates.length === 0 ? (
            <Text className="px-4 py-5 text-center text-muted-foreground text-sm">
              {m.mobile_editor_mentionsuggestions_no_matches()}
            </Text>
          ) : null}
          {candidates.map((candidate) => {
            const typeLabel = TYPE_LABELS[candidate.type];
            return (
              <Pressable
                key={keyOf(candidate)}
                onLayout={(event) => {
                  const { height } = event.nativeEvent.layout;
                  setRowHeights((current) =>
                    current[keyOf(candidate)] === height
                      ? current
                      : { ...current, [keyOf(candidate)]: height },
                  );
                }}
                testID={`mentionCandidate-${candidate.id}`}
                onPress={() => onSelect(candidate)}
                accessibilityRole="button"
                accessibilityLabel={m.mobile_mention_candidate({ name: candidate.text })}
                className="min-h-12 flex-row items-center gap-2.5 px-3 py-2 active:bg-muted/50"
              >
                <View className="w-7 items-center">
                  <Leading candidate={candidate} />
                </View>
                <View className="min-w-0 flex-1">
                  <Text className="font-medium text-sm leading-tight" numberOfLines={2}>
                    {candidate.text}
                  </Text>
                  {candidate.subtitle ? (
                    <Text className="text-muted-foreground text-xs leading-tight" numberOfLines={1}>
                      {candidate.subtitle}
                    </Text>
                  ) : null}
                </View>
                {typeLabel === null ? null : (
                  <Text className="text-muted-foreground text-xs">{typeLabel}</Text>
                )}
              </Pressable>
            );
          })}
        </ScrollView>
      </GlassSurface>
    </View>
  );
};

import type { LegendListRef } from "@legendapp/list/react-native";
import type { MentionSuggestionItem, SearchableMentionable } from "@reintersect/tiptap/isomorphic";
import type { ReactNode, RefObject } from "react";
import type { LayoutChangeEvent } from "react-native";
import type { SharedValue } from "react-native-reanimated";
import { LegendList } from "@legendapp/list/react-native";
import { m } from "@reintersect/copy/messages";
import { cn, Text } from "@reintersect/ui-react-native";
import { HeaderHeightContext } from "expo-router/react-navigation";
import { Hash } from "lucide-react-native";
import { useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { AvatarWrapper } from "@/components/AvatarWrapper";
import { Blobatar } from "@/components/Blobatar";
import { Icon } from "@/components/native/Icon";
import { MaterialGlass } from "@/components/native/MaterialGlass";
import { PRESENCE_EASE, PRESENCE_FAST_MS, PRESENCE_MS } from "@/components/native/presenceMotion";
import { SCROLL_EDGE_CLEARANCE } from "@/components/native/scrollEdge";
import { useRevealStage } from "@/components/native/useRevealStage";
import { ReintersectMarkAvatar } from "@/components/ReintersectMarkAvatar";
import { mentionListHeight } from "./mentionListHeight";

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

interface MentionCandidateRowProps {
  candidate: MentionSuggestionItem;
  onSelect: (candidate: MentionSuggestionItem) => void;
}

const MentionCandidateRow = ({ candidate, onSelect }: MentionCandidateRowProps) => {
  const typeLabel = TYPE_LABELS[candidate.type];

  return (
    <Pressable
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
const GLASS_RADIUS = 20;
const CHIP_RADIUS = 16;
const REVEAL_RISE_PX = 6;
const MIN_ABOVE_HEIGHT = 96;
const LIST_MAX_HEIGHT = 192;
const LIST_BOTTOM_PADDING = 4;
const ROW_ESTIMATE = 48;
const LIST_PADDING = { paddingBottom: LIST_BOTTOM_PADDING };
const NO_SIZES: ReadonlyMap<string, number> = new Map();

interface MeasuredList {
  readonly keys: string;
  readonly content: number;
  readonly heights: ReadonlyMap<string, number>;
}

interface ShownSuggestions {
  readonly candidates: readonly MentionSuggestionItem[];
  readonly typeFilter: SearchableMentionable | null;
}

const KEY_SEPARATOR = "\u001f";

const keyOf = (candidate: MentionSuggestionItem) => `${candidate.type}-${candidate.id}`;

interface SuggestionsGlassProps {
  readonly placement: MentionSuggestionsProps["placement"];
  readonly materialized: boolean;
  readonly progress: SharedValue<number>;
  readonly radius: number;
  readonly frame?: boolean;
  readonly children: ReactNode;
}

const SuggestionsGlass = ({
  placement,
  materialized,
  progress,
  radius,
  frame = false,
  children,
}: SuggestionsGlassProps) => (
  <MaterialGlass
    materialized={materialized}
    progress={progress}
    radius={radius}
    style={frame && placement === "below" ? GLASS_SHRINK : undefined}
  >
    {children}
  </MaterialGlass>
);

type Placement = MentionSuggestionsProps["placement"];

interface RevealOptions {
  readonly open: boolean;
  readonly ready: boolean;
  readonly placement: Placement;
  readonly onHidden: () => void;
}

const useSuggestionsReveal = ({ open, ready, placement, onHidden }: RevealOptions) => {
  const reduceMotion = useReducedMotion();
  const progress = useSharedValue(0);
  const stage = useRevealStage(progress);
  const hidden = useRef(onHidden);
  const riseFrom = placement === "above" ? REVEAL_RISE_PX : -REVEAL_RISE_PX;

  useLayoutEffect(() => {
    hidden.current = onHidden;
  });

  useEffect(() => {
    const settle = () => hidden.current();

    progress.set(
      withTiming(
        ready ? 1 : 0,
        { duration: ready ? PRESENCE_MS : PRESENCE_FAST_MS, easing: PRESENCE_EASE },
        (finished) => {
          if (finished && !open) scheduleOnRN(settle);
        },
      ),
    );
  }, [open, progress, ready]);

  const frameStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: reduceMotion ? 0 : (1 - progress.get()) * riseFrom }],
  }));
  const contentStyle = useAnimatedStyle(() => ({ opacity: progress.get() }));

  return { progress, ...stage, frameStyle, contentStyle };
};

type SuggestionsReveal = ReturnType<typeof useSuggestionsReveal>;

interface TypeTabsProps {
  readonly placement: Placement;
  readonly reveal: SuggestionsReveal;
  readonly typeFilter: SearchableMentionable | null;
  readonly onChangeTypeFilter: (type: SearchableMentionable | null) => void;
  readonly onLayout: (event: LayoutChangeEvent) => void;
}

const TypeTabs = ({
  placement,
  reveal,
  typeFilter,
  onChangeTypeFilter,
  onLayout,
}: TypeTabsProps) => (
  <ScrollView
    horizontal
    onLayout={onLayout}
    keyboardShouldPersistTaps="always"
    showsHorizontalScrollIndicator={false}
    contentContainerClassName="flex-row items-center gap-1.5 px-2 pt-2 pb-1"
  >
    {TYPE_TABS.map((tab) => {
      const selected = typeFilter === tab.value;
      return (
        <SuggestionsGlass
          key={tab.label}
          placement={placement}
          materialized={reveal.materialized}
          progress={reveal.progress}
          radius={CHIP_RADIUS}
        >
          <Animated.View style={reveal.contentStyle}>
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
          </Animated.View>
        </SuggestionsGlass>
      );
    })}
  </ScrollView>
);

interface ListLimitOptions {
  readonly placement: Placement;
  readonly maxHeight: number | undefined;
  readonly tabsHeight: number;
}

const listLimitFor = ({ placement, maxHeight, tabsHeight }: ListLimitOptions) =>
  placement === "above" && maxHeight !== undefined
    ? Math.min(maxHeight - tabsHeight, LIST_MAX_HEIGHT * 2)
    : LIST_MAX_HEIGHT;

interface HeldOptions extends ShownSuggestions {
  readonly open: boolean;
}

interface HeldSuggestions extends ShownSuggestions {
  readonly keys: string;
}

const listKeys = (candidates: readonly MentionSuggestionItem[]) =>
  candidates.map(keyOf).join(KEY_SEPARATOR);

const useHeldSuggestions = ({ open, candidates, typeFilter }: HeldOptions) => {
  const keys = listKeys(candidates);
  const [held, setHeld] = useState<HeldSuggestions | null>(
    open ? { candidates, typeFilter, keys } : null,
  );
  const stale = held?.keys !== keys || held?.typeFilter !== typeFilter;

  if (open && stale) setHeld({ candidates, typeFilter, keys });

  const shown: ShownSuggestions | null = open ? { candidates, typeFilter } : held;

  return [shown, () => setHeld(null)] as const;
};

interface SuggestionsFrameProps {
  readonly frameRef: RefObject<View | null>;
  readonly placement: Placement;
  readonly reveal: SuggestionsReveal;
  readonly maxHeight: number | undefined;
  readonly onLayout: () => void;
  readonly children: ReactNode;
}

const SuggestionsFrame = ({
  frameRef,
  placement,
  reveal,
  maxHeight,
  onLayout,
  children,
}: SuggestionsFrameProps) => {
  const above = placement === "above";

  return (
    <View
      ref={frameRef}
      onLayout={onLayout}
      className={above ? "mb-2" : "mt-2 shrink"}
      style={above && maxHeight !== undefined ? { maxHeight } : null}
    >
      <Animated.View
        pointerEvents={reveal.interactive ? "auto" : "none"}
        accessibilityElementsHidden={!reveal.interactive}
        importantForAccessibility={reveal.interactive ? "auto" : "no-hide-descendants"}
        className="shrink"
        style={reveal.frameStyle}
        testID="mentionSuggestions"
      >
        <SuggestionsGlass
          placement={placement}
          materialized={reveal.materialized}
          progress={reveal.progress}
          radius={GLASS_RADIUS}
          frame
        >
          {children}
        </SuggestionsGlass>
      </Animated.View>
    </View>
  );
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
  const listRef = useRef<LegendListRef>(null);
  const [maxHeight, setMaxHeight] = useState<number>();
  const [tabsHeight, setTabsHeight] = useState(0);
  const [measured, setMeasured] = useState<MeasuredList | null>(null);
  const open = active && (candidates.length > 0 || typeFilter !== null);
  const [shown, clearShown] = useHeldSuggestions({ open, candidates, typeFilter });
  const placed = placement === "below" || maxHeight !== undefined;
  const reveal = useSuggestionsReveal({
    open,
    ready: open && measured !== null && placed,
    placement,
    onHidden: () => {
      clearShown();
      setMeasured(null);
      setMaxHeight(undefined);
    },
  });

  const clearHeaderBlur = () => {
    if (placement !== "above") return;
    frameRef.current?.measureInWindow((_x, y, _width, height) => {
      const clearTop = headerHeight + SCROLL_EDGE_CLEARANCE;
      setMaxHeight(Math.max(y + height - clearTop, MIN_ABOVE_HEIGHT));
    });
  };

  if (shown === null) return null;

  const keys = shown.candidates.map(keyOf);
  const shownKeys = keys.join(KEY_SEPARATOR);
  const sizes = measured?.heights ?? NO_SIZES;
  const listHeight = mentionListHeight({
    heights: keys.map((key) => sizes.get(key) ?? 0),
    limit: listLimitFor({ placement, maxHeight, tabsHeight }),
    contentHeight: measured?.keys === shownKeys ? measured.content : null,
    padding: LIST_BOTTOM_PADDING,
    rowEstimate: ROW_ESTIMATE,
  });

  const measureList = (_width: number, height: number) => {
    if (height <= 0) return;

    setMeasured({
      keys: shownKeys,
      content: Math.ceil(height),
      heights: new Map(listRef.current?.getState().sizes ?? NO_SIZES),
    });
  };

  return (
    <SuggestionsFrame
      frameRef={frameRef}
      placement={placement}
      reveal={reveal}
      maxHeight={maxHeight}
      onLayout={clearHeaderBlur}
    >
      <TypeTabs
        placement={placement}
        reveal={reveal}
        typeFilter={shown.typeFilter}
        onChangeTypeFilter={onChangeTypeFilter}
        onLayout={(event) => setTabsHeight(event.nativeEvent.layout.height)}
      />
      <Animated.View className="shrink" style={[{ height: listHeight }, reveal.contentStyle]}>
        <LegendList
          ref={listRef}
          data={shown.candidates}
          extraData={onSelect}
          keyExtractor={keyOf}
          estimatedItemSize={ROW_ESTIMATE}
          recycleItems
          keyboardShouldPersistTaps="always"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={LIST_PADDING}
          onContentSizeChange={measureList}
          ListEmptyComponent={
            <Text className="px-4 py-5 text-center text-muted-foreground text-sm">
              {m.mobile_editor_mentionsuggestions_no_matches()}
            </Text>
          }
          renderItem={({ item }) => <MentionCandidateRow candidate={item} onSelect={onSelect} />}
        />
      </Animated.View>
    </SuggestionsFrame>
  );
};

import type { TabAttrs } from "@reintersect/tiptap/isomorphic/blockUi";
import type { TabEntry } from "@reintersect/tiptap/isomorphic/blockUiView";
import type { NodeRendererProps } from "@reintersect/tiptap/react-native";
import type { NativeMenuItem } from "@/components/native/types";
import { m } from "@reintersect/copy/messages";
import { TabsAttrsSchema } from "@reintersect/tiptap/isomorphic/blockUi";
import {
  decodeAttrs,
  formatBlockNumber,
  tabEntries,
  tabsOverflow,
} from "@reintersect/tiptap/isomorphic/blockUiView";
import { cn, Text } from "@reintersect/ui-react-native";
import { Array, Option } from "effect";
import { ChevronDown } from "lucide-react-native";
import { useMemo, useState } from "react";
import { Pressable, View } from "react-native";
import { BlockDropdown } from "@/components/blocks/core/BlockDropdown";
import { BlockIcon } from "@/components/blocks/core/BlockIcon";
import {
  BlockLabel,
  LabelRevealContext,
  useLabelReveal,
} from "@/components/blocks/core/BlockLabel";
import { BlockUiContent } from "@/components/blocks/core/BlockUiTree";
import { useBlockSession, useBlockStore, useTabsKey } from "@/components/blocks/core/context";
import { FlowChildren, useFlowEntries } from "@/components/blocks/core/FlowChildren";
import { TONE_CLASSES } from "@/components/blocks/core/tones";
import { Icon } from "@/components/native/Icon";
import { useTheme } from "@/hooks/useTheme";
import { haptics } from "@/lib/haptics";

const TAB_CLASS = "h-10 min-w-0 shrink flex-row items-center gap-1.5 border-b-2 px-2.5";

const TabHeading = ({ tab, active }: { tab: TabAttrs; active: boolean }) => {
  const theme = useTheme();

  return (
    <>
      {tab.icon ? (
        <BlockIcon
          name={tab.icon}
          size={14}
          color={active ? theme.foreground : theme.toneNeutralInk}
        />
      ) : null}
      <BlockLabel
        labelRole="tab"
        text={tab.label}
        className={cn(
          "font-medium text-[13px] leading-[18px]",
          active ? "text-foreground" : TONE_CLASSES.neutral.ink,
        )}
      />
      {tab.count === undefined ? null : (
        <View className="rounded-full bg-foreground/[0.07] px-1.5">
          <Text
            className={cn(
              "font-medium text-[11px] tabular-nums leading-[17px]",
              TONE_CLASSES.neutral.ink,
            )}
          >
            {formatBlockNumber({ value: tab.count, density: "axis", hydrated: true }).text}
          </Text>
        </View>
      )}
    </>
  );
};

interface TabsViewProps {
  readonly node: NodeRendererProps["node"];
  readonly entries: Array.NonEmptyReadonlyArray<TabEntry>;
  readonly label?: string;
}

const StackedTabs = ({ node, entries }: TabsViewProps) => (
  <View className="min-w-0 gap-6">
    {entries.map((entry) => (
      <View key={entry.key} className="min-w-0 gap-2">
        <View accessibilityRole="header" className="min-w-0 flex-row items-center gap-1.5">
          <TabHeading tab={entry.tab} active={false} />
        </View>
        <BlockUiContent nodes={[entry.panel]} parent={node} />
      </View>
    ))}
  </View>
);

interface TabTriggerProps {
  readonly entry: TabEntry;
  readonly active: boolean;
  readonly onSelect: (entry: TabEntry) => void;
}

const TabTrigger = ({ entry, active, onSelect }: TabTriggerProps) => {
  const { reveal, onLongPress } = useLabelReveal();

  return (
    <LabelRevealContext value={reveal}>
      <Pressable
        accessibilityRole="tab"
        accessibilityLabel={entry.tab.label}
        accessibilityState={{ selected: active }}
        onPress={() => onSelect(entry)}
        onLongPress={onLongPress}
        className={cn(TAB_CLASS, active ? "border-foreground" : "border-transparent")}
      >
        <TabHeading tab={entry.tab} active={active} />
      </Pressable>
    </LabelRevealContext>
  );
};

interface MoreTabsProps {
  readonly overflow: ReadonlyArray<TabEntry>;
  readonly onSelect: (entry: TabEntry) => void;
}

const MoreTabs = ({ overflow, onSelect }: MoreTabsProps) => {
  const theme = useTheme();
  const items = Array.map(
    overflow,
    (entry): NativeMenuItem => ({ label: entry.tab.label, onPress: () => onSelect(entry) }),
  );

  return (
    <BlockDropdown items={items}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={m.integration_blocks_interactive_tabs_more_label({
          count: overflow.length,
        })}
        className={cn(TAB_CLASS, "shrink-0 border-transparent")}
      >
        <Text className={cn("font-medium text-[13px] leading-[18px]", TONE_CLASSES.neutral.ink)}>
          {m.integration_blocks_interactive_tabs_more()}
        </Text>
        <Icon icon={ChevronDown} size={14} color={theme.toneNeutralInk} />
      </Pressable>
    </BlockDropdown>
  );
};

interface TabMeasures {
  readonly widths: ReadonlyMap<string, number>;
  readonly more: number;
  readonly available: number | undefined;
}

const NO_MEASURES: TabMeasures = { widths: new Map(), more: 0, available: undefined };

const UNMEASURED = { opacity: 0 } as const;

const TabStrip = ({ node, entries, label }: TabsViewProps) => {
  const store = useBlockStore();
  const key = useTabsKey(node);
  const [measures, setMeasures] = useState(NO_MEASURES);
  const chosen = store.tab(key);
  const active = Option.getOrElse(
    Array.findFirst(entries, (entry) => entry.key === chosen),
    () => Array.headNonEmpty(entries),
  );
  const widths = Array.map(entries, (entry) => measures.widths.get(entry.key));
  const measured =
    measures.available !== undefined && Array.every(widths, (width) => width !== undefined);
  const layout = measured
    ? tabsOverflow({
        widths: Array.map(widths, (width) => width ?? 0),
        available: measures.available ?? 0,
        selected: entries.indexOf(active),
        moreWidth: measures.more,
      })
    : { visible: Array.map(entries, (_, index) => index), overflow: [] };
  const visible = Array.filterMap(layout.visible, (index) => Array.get(entries, index));
  const overflow = Array.filterMap(layout.overflow, (index) => Array.get(entries, index));

  const select = (entry: TabEntry) => {
    if (entry.key === active.key) return;

    haptics.select();
    store.selectTab(key, entry.key);
  };

  const measureTab = (tabKey: string, width: number) =>
    setMeasures((current) =>
      current.widths.get(tabKey) === width
        ? current
        : { ...current, widths: new Map(current.widths).set(tabKey, width) },
    );

  return (
    <View className="min-w-0">
      <View
        pointerEvents="none"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        className="absolute flex-row opacity-0"
      >
        {entries.map((entry) => (
          <View
            key={entry.key}
            className={cn(TAB_CLASS, "shrink-0")}
            onLayout={({ nativeEvent }) => measureTab(entry.key, nativeEvent.layout.width)}
          >
            <TabHeading tab={entry.tab} active={false} />
          </View>
        ))}
        <View
          className={cn(TAB_CLASS, "shrink-0")}
          onLayout={({ nativeEvent }) =>
            setMeasures((current) => ({ ...current, more: nativeEvent.layout.width }))
          }
        >
          <Text className="font-medium text-[13px] leading-[18px]">
            {m.integration_blocks_interactive_tabs_more()}
          </Text>
          <Icon icon={ChevronDown} size={14} />
        </View>
      </View>
      <View
        accessibilityRole="tablist"
        accessibilityLabel={label}
        className="min-w-0 flex-row overflow-hidden"
        style={measured ? undefined : UNMEASURED}
        onLayout={({ nativeEvent }) =>
          setMeasures((current) => ({ ...current, available: nativeEvent.layout.width }))
        }
      >
        <View className="absolute inset-x-0 bottom-0 h-px bg-border/70" />
        {visible.map((entry) => (
          <TabTrigger
            key={entry.key}
            entry={entry}
            active={entry.key === active.key}
            onSelect={select}
          />
        ))}
        {overflow.length > 0 ? <MoreTabs overflow={overflow} onSelect={select} /> : null}
      </View>
      <View className="pt-3">
        <BlockUiContent nodes={[active.panel]} parent={node} />
      </View>
    </View>
  );
};

export const TabsNode = ({ node }: NodeRendererProps) => {
  const { mode } = useBlockSession();
  const entries = useMemo(() => tabEntries(node), [node]);
  const label = useMemo(
    () => Option.getOrUndefined(decodeAttrs(TabsAttrsSchema, node.attrs))?.label,
    [node.attrs],
  );

  if (!Array.isNonEmptyReadonlyArray(entries)) return null;

  return mode.kind === "static" ? (
    <StackedTabs node={node} entries={entries} />
  ) : (
    <TabStrip node={node} entries={entries} label={label} />
  );
};

export const TabPanelNode = ({ node, children }: NodeRendererProps) => {
  const entries = useFlowEntries(node);

  return (
    <View className="min-w-0">
      <FlowChildren entries={entries}>{children}</FlowChildren>
    </View>
  );
};

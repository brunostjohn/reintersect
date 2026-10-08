import type { ReactNode, RefObject } from "react";
import type { EnrichedTextInputInstance, OnChangeStateEvent } from "react-native-enriched-html";
import type { ToolbarItem } from "./toolbarItems";
import { hslWithAlpha } from "@reintersect/ui-react-native";
import { Match } from "effect";
import { createContext, Fragment, useContext } from "react";
import { Pressable, View } from "react-native";
import { NativeDropdown } from "@/components/menus/NativeDropdown";
import { Icon } from "@/components/native/Icon";
import { useTheme } from "@/hooks/useTheme";
import { EdgeFadeScrollRow } from "./EdgeFadeScrollRow";

export const EnrichedToolbarHeader = createContext<ReactNode>(null);

type ToolbarState = OnChangeStateEvent | null;

const itemStatus = (item: ToolbarItem, state: ToolbarState) =>
  Match.value(item.action).pipe(
    Match.discriminatorsExhaustive("kind")({
      command: (action) => ({
        active: state?.[action.state].isActive ?? false,
        blocking: state?.[action.state].isBlocking ?? false,
      }),
      link: () => ({
        active: state?.link.isActive ?? false,
        blocking: state?.link.isBlocking ?? false,
      }),
      menu: (action) => ({ active: action.isActive(state), blocking: false }),
      press: () => ({ active: false, blocking: false }),
    }),
  );

interface ToolbarGlyphProps {
  readonly item: ToolbarItem;
  readonly active: boolean;
  readonly blocking: boolean;
}

const ITEM_STYLE = { flexGrow: 1, height: 44, minWidth: 40 };

const ITEM_HIT_SLOP = { left: 2, right: 2 };

const ACTIVE_ALPHA = 0.1;

const ToolbarGlyph = ({ item, active, blocking }: ToolbarGlyphProps) => {
  const theme = useTheme();

  return (
    <View
      className="size-9 items-center justify-center rounded-full"
      style={active ? { backgroundColor: hslWithAlpha(theme.foreground, ACTIVE_ALPHA) } : undefined}
    >
      <Icon icon={item.icon} size={18} tone={blocking ? "tertiary" : "label"} />
    </View>
  );
};

export interface EnrichedToolbarProps {
  readonly items: readonly ToolbarItem[];
  readonly state: ToolbarState;
  readonly editorRef: RefObject<EnrichedTextInputInstance | null>;
  readonly onRequestLink: () => void;
}

export const EnrichedToolbar = ({
  items,
  state,
  editorRef,
  onRequestLink,
}: EnrichedToolbarProps) => {
  const header = useContext(EnrichedToolbarHeader);

  const renderItem = (item: ToolbarItem) => {
    const { active, blocking } = itemStatus(item, state);

    if (item.action.kind === "menu") {
      const { options } = item.action;
      return (
        <NativeDropdown
          label={item.label}
          style={ITEM_STYLE}
          items={options.map((option) => ({
            checked: option.isActive(state),
            disabled: option.isBlocking(state),
            label: option.label,
            onPress: () => {
              const editor = editorRef.current;
              if (editor) option.run(editor, state);
            },
          }))}
        >
          <View
            testID={`toolbar-${item.key}`}
            accessibilityRole="button"
            accessibilityLabel={item.label}
            accessibilityState={{ selected: active }}
            className="h-11 items-center justify-center"
          >
            <ToolbarGlyph item={item} active={active} blocking={blocking} />
          </View>
        </NativeDropdown>
      );
    }

    const handlePress = () =>
      Match.value(item.action).pipe(
        Match.discriminatorsExhaustive("kind")({
          command: ({ run }) => {
            const editor = editorRef.current;
            if (editor) run(editor);
          },
          link: () => onRequestLink(),
          menu: () => undefined,
          press: ({ onPress }) => onPress(),
        }),
      );

    return (
      <Pressable
        testID={`toolbar-${item.key}`}
        onPress={handlePress}
        disabled={blocking}
        accessibilityRole="button"
        accessibilityLabel={item.label}
        accessibilityState={{ disabled: blocking, selected: active }}
        hitSlop={ITEM_HIT_SLOP}
        className="items-center justify-center active:opacity-60"
        style={ITEM_STYLE}
      >
        <ToolbarGlyph item={item} active={active} blocking={blocking} />
      </Pressable>
    );
  };

  return (
    <>
      {header ? <View className="px-1">{header}</View> : null}
      <EdgeFadeScrollRow contentContainerClassName="grow flex-row items-center px-1">
        {items.map((item) => (
          <Fragment key={item.key}>
            {renderItem(item)}
            {item.dividerAfter ? <View className="w-2" /> : null}
          </Fragment>
        ))}
      </EdgeFadeScrollRow>
    </>
  );
};

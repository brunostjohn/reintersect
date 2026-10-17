import type { ReactNode } from "react";
import type { AccessibilityActionEvent } from "react-native";
import type { SharedValue } from "react-native-reanimated";
import type { NativeMenuItem } from "@/components/native/types";
import { m } from "@reintersect/copy/messages";
import { BODY_EMOJI_LINE_HEIGHT, cn, EmojiText, Text } from "@reintersect/ui-react-native";
import { Stack, useNavigation } from "expo-router";
import { ChevronDown } from "lucide-react-native";
import { memo, useLayoutEffect, useState, useSyncExternalStore } from "react";
import { Pressable, useWindowDimensions, View } from "react-native";
import { NativeDropdown } from "@/components/menus/NativeDropdown";
import { HeaderPillReveal } from "@/components/native/HeaderPillReveal";
import { Icon } from "@/components/native/Icon";
import { WordFitText } from "@/components/WordFitText";
import { useScrollEdgeTitle } from "@/hooks/useScrollEdgeTitle";
import { useTheme } from "@/hooks/useTheme";

const EMOJI_SIZE = 17;
const EMOJI_STYLE = { lineHeight: BODY_EMOJI_LINE_HEIGHT };
const CHEVRON_SIZE = 14;
const BAR_RESERVE = 108;
const TRAILING_ITEM_WIDTH = 50;
const MIN_PILL_WIDTH = 96;
const SECONDARY_ACTION = "secondary";

export interface HeaderPillTextProps {
  readonly text: string;
  readonly glyph?: ReactNode;
  readonly fixed?: boolean;
}

export const HeaderPillText = ({ text, glyph, fixed = false }: HeaderPillTextProps) => (
  <View className={cn("flex-row items-center gap-1.5", fixed ? "shrink-0" : "min-w-0 shrink")}>
    {glyph}
    <Text numberOfLines={1} className="min-w-0 shrink text-body text-muted-foreground">
      {text}
    </Text>
  </View>
);

export interface HeaderPillAction {
  readonly label: string;
  readonly onPress: () => void;
}

export interface HeaderTitlePillProps {
  readonly name: string;
  readonly emoji?: string;
  readonly avatar?: ReactNode;
  readonly nameAccessory?: ReactNode;
  readonly detail?: ReactNode;
  readonly menu?: ReadonlyArray<NativeMenuItem>;
  readonly onPress?: () => void;
  readonly trailingActions: number;
  readonly hidden?: boolean;
  readonly reveal?: SharedValue<number>;
  readonly accessibilityHint?: string;
  readonly accessibilityValue?: string;
  readonly accessibilityAction?: HeaderPillAction;
  readonly testID?: string;
}

interface PillBodyProps
  extends Omit<HeaderTitlePillProps, "trailingActions" | "hidden" | "reveal"> {
  readonly maxWidth: number;
}

interface PillHostState extends PillBodyProps {
  readonly reveal: SharedValue<number> | undefined;
}

interface PillStore {
  readonly subscribe: (listener: () => void) => () => void;
  readonly snapshot: () => PillHostState;
  readonly set: (next: PillHostState) => void;
}

const createPillStore = (initial: PillHostState): PillStore => {
  const state = { props: initial };
  const listeners = new Set<() => void>();

  return {
    subscribe: (listener) => {
      listeners.add(listener);

      return () => {
        listeners.delete(listener);
      };
    },
    snapshot: () => state.props,
    set: (next) => {
      state.props = next;
      for (const listener of listeners) listener();
    },
  };
};

const PillBody = ({
  name,
  emoji,
  avatar,
  nameAccessory,
  detail,
  menu,
  onPress,
  accessibilityHint,
  accessibilityValue,
  accessibilityAction,
  testID,
  maxWidth,
}: PillBodyProps) => {
  const interactive = menu !== undefined || onPress !== undefined;
  const a11y = {
    testID,
    accessible: true,
    accessibilityRole: interactive ? ("button" as const) : ("header" as const),
    accessibilityLabel: name,
    accessibilityHint,
    accessibilityValue: accessibilityValue === undefined ? undefined : { text: accessibilityValue },
    accessibilityActions:
      accessibilityAction === undefined
        ? undefined
        : [{ name: SECONDARY_ACTION, label: accessibilityAction.label }],
    onAccessibilityAction: ({ nativeEvent }: AccessibilityActionEvent) => {
      if (nativeEvent.actionName === SECONDARY_ACTION) accessibilityAction?.onPress();
    },
  };
  const layout = cn("h-9 flex-row items-center gap-2 pr-2", avatar === undefined ? "pl-2" : "pl-1");
  const glyph =
    emoji === undefined || emoji === "" ? null : (
      <EmojiText size={EMOJI_SIZE} style={EMOJI_STYLE}>
        {emoji}
      </EmojiText>
    );
  const fitKey = [maxWidth, avatar === undefined, glyph === null, menu === undefined].join(":");
  const content = (
    <>
      {avatar ?? glyph}
      <WordFitText
        text={name}
        numberOfLines={1}
        hug
        fitKey={fitKey}
        containerClassName="min-w-0 shrink"
        className="font-semibold text-body"
      />
      {nameAccessory}
      {detail === undefined ? null : (
        <Text className="shrink-0 text-body text-muted-foreground">·</Text>
      )}
      {detail}
      {menu === undefined ? null : <Icon icon={ChevronDown} size={CHEVRON_SIZE} tone="secondary" />}
    </>
  );

  if (menu !== undefined) {
    return (
      <NativeDropdown items={menu} style={{ maxWidth }}>
        <View {...a11y} className={layout} style={{ maxWidth }}>
          {content}
        </View>
      </NativeDropdown>
    );
  }

  if (onPress !== undefined) {
    return (
      <Pressable
        {...a11y}
        onPress={onPress}
        className={cn(layout, "active:opacity-70")}
        style={{ maxWidth }}
      >
        {content}
      </Pressable>
    );
  }

  return (
    <View {...a11y} className={layout} style={{ maxWidth }}>
      {content}
    </View>
  );
};

interface PillHostProps {
  readonly store: PillStore;
}

const PillHost = ({ store }: PillHostProps) => {
  const { reveal, ...props } = useSyncExternalStore(store.subscribe, store.snapshot);

  if (reveal === undefined) return <PillBody {...props} />;

  return (
    <HeaderPillReveal progress={reveal}>
      <PillBody {...props} />
    </HeaderPillReveal>
  );
};

const HeaderTitlePillView = ({
  trailingActions,
  hidden = false,
  reveal,
  ...body
}: HeaderTitlePillProps) => {
  const navigation = useNavigation();
  const theme = useTheme();
  const { width } = useWindowDimensions();
  const titleOptions = useScrollEdgeTitle(body.name, false);
  const rootOfNestedStack = navigation.getState()?.index === 0 && navigation.canGoBack();
  const maxWidth = Math.max(
    MIN_PILL_WIDTH,
    width - BAR_RESERVE - TRAILING_ITEM_WIDTH * trailingActions,
  );
  const pill = { ...body, maxWidth, reveal };
  const [store] = useState(() => createPillStore(pill));

  useLayoutEffect(() => {
    store.set(pill);
  });

  return (
    <>
      <Stack.Screen options={{ ...titleOptions, headerBackVisible: true }} />
      <Stack.Toolbar placement="left">
        <Stack.Toolbar.Button
          hidden={!rootOfNestedStack}
          separateBackground
          icon="chevron.backward"
          tintColor={theme.foreground}
          accessibilityLabel={m.common_actions_back()}
          onPress={() => navigation.goBack()}
        />
        <Stack.Toolbar.View hidden={hidden} hidesSharedBackground={reveal !== undefined}>
          <PillHost store={store} />
        </Stack.Toolbar.View>
      </Stack.Toolbar>
    </>
  );
};

export const HeaderTitlePill = memo(HeaderTitlePillView);

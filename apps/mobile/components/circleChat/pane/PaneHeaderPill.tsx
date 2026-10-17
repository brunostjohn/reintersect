import type { SharedValue } from "react-native-reanimated";
import type { PaneConversationPillProps } from "./PanePillBodies";
import type { PaneStore } from "./paneStore";
import { m } from "@reintersect/copy/messages";
import { Stack, useNavigation } from "expo-router";
import { memo, useLayoutEffect, useState } from "react";
import { useWindowDimensions, View } from "react-native";
import { useDerivedValue } from "react-native-reanimated";
import { useScrollEdgeTitle } from "@/hooks/useScrollEdgeTitle";
import { useTheme } from "@/hooks/useTheme";
import { PaneCirclePill, PaneConversationPill } from "./PanePillBodies";
import { PANE_PILL_INSET, PanePillLayer } from "./PanePillLayer";
import { createPaneStore, usePaneStore } from "./paneStore";

const BAR_RESERVE = 108;
const TRAILING_ITEM_WIDTH = 50;
const MIN_PILL_WIDTH = 96;

interface PanePillContent {
  readonly circleEmoji: string;
  readonly circleName: string;
  readonly card: PaneConversationPillProps["card"] | undefined;
  readonly maxWidth: number;
  readonly onPress: () => void;
}

interface PanePillHostProps {
  readonly content: PaneStore<PanePillContent>;
  readonly swap: SharedValue<number>;
  readonly cover: PaneStore<boolean>;
}

const PanePillHost = ({ content, swap, cover }: PanePillHostProps) => {
  const { circleEmoji, circleName, card, maxWidth, onPress } = usePaneStore(content);
  const covered = usePaneStore(cover);
  const rest = useDerivedValue(() => 1 - swap.get());
  const press = { maxWidth, onPress, accessibilityHint: m.circle_chat_pane_show_in_chat() };

  return (
    <View className="items-start">
      <PanePillLayer shown={!covered} opacity={rest}>
        <PaneCirclePill {...press} emoji={circleEmoji} name={circleName} />
      </PanePillLayer>
      {card === undefined ? null : (
        <PanePillLayer shown={covered} opacity={swap} stacked>
          <PaneConversationPill
            {...press}
            card={card}
            circleEmoji={circleEmoji}
            circleName={circleName}
          />
        </PanePillLayer>
      )}
    </View>
  );
};

export interface PaneHeaderPillProps extends Omit<PanePillContent, "maxWidth"> {
  readonly trailingActions: number;
  readonly swap: SharedValue<number>;
  readonly cover: PaneStore<boolean>;
}

const PaneHeaderPillView = ({ trailingActions, swap, cover, ...pill }: PaneHeaderPillProps) => {
  const navigation = useNavigation();
  const theme = useTheme();
  const { width } = useWindowDimensions();
  const titleOptions = useScrollEdgeTitle(pill.circleName, false);
  const rootOfNestedStack = navigation.getState()?.index === 0 && navigation.canGoBack();
  const maxWidth =
    Math.max(MIN_PILL_WIDTH, width - BAR_RESERVE - TRAILING_ITEM_WIDTH * trailingActions) -
    PANE_PILL_INSET * 2;
  const content = { ...pill, maxWidth };
  const [store] = useState(() => createPaneStore(content));

  useLayoutEffect(() => {
    store.set(content);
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
        <Stack.Toolbar.View hidesSharedBackground>
          <PanePillHost content={store} swap={swap} cover={cover} />
        </Stack.Toolbar.View>
      </Stack.Toolbar>
    </>
  );
};

export const PaneHeaderPill = memo(PaneHeaderPillView);

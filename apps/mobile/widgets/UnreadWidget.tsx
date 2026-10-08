import type { WidgetEnvironment } from "expo-widgets";
import { HStack, Rectangle, Spacer, Text, VStack, ZStack } from "@expo/ui/swift-ui";
import { font, foregroundStyle, frame, padding } from "@expo/ui/swift-ui/modifiers";
import { m } from "@reintersect/copy/messages";
import { createWidget } from "expo-widgets";

export interface UnreadWidgetProps {
  count: number;
  first: string;
  second: string;
}

const UnreadWidgetLayout = (props: UnreadWidgetProps, environment: WidgetEnvironment) => {
  "widget";
  const count = props.count ?? 0;
  const caughtUp = count === 0;
  const unreadLabel = m.mobile_widget_unread_updates({ count });

  return (
    <ZStack>
      <Rectangle
        modifiers={[
          foregroundStyle({
            colors: ["#9068f7", "#773aed"],
            endPoint: { x: 0.5, y: 1 },
            startPoint: { x: 0.5, y: 0 },
            type: "linearGradient",
          }),
          frame({ maxHeight: Number.POSITIVE_INFINITY, maxWidth: Number.POSITIVE_INFINITY }),
        ]}
      />
      <VStack
        alignment="leading"
        spacing={4}
        modifiers={[
          frame({ alignment: "leading", maxWidth: Number.POSITIVE_INFINITY }),
          padding({ all: 14 }),
        ]}
      >
        <Text modifiers={[font({ size: 12, weight: "semibold" }), foregroundStyle("#ffffffcc")]}>
          {m.mobile_widget_brand()}
        </Text>
        <Spacer />
        <Text modifiers={[font({ size: 40, weight: "bold" }), foregroundStyle("#ffffff")]}>
          {caughtUp ? "0" : String(count)}
        </Text>
        <Text modifiers={[font({ size: 12, weight: "medium" }), foregroundStyle("#ffffffb3")]}>
          {caughtUp ? m.mobile_widget_caught_up() : unreadLabel}
        </Text>
        {environment.widgetFamily === "systemMedium" && !caughtUp && (
          <VStack alignment="leading" spacing={2} modifiers={[padding({ top: 6 })]}>
            {props.first !== "" && (
              <HStack spacing={4}>
                <Text
                  modifiers={[font({ size: 12, weight: "medium" }), foregroundStyle("#ffffff")]}
                >
                  {props.first}
                </Text>
                <Spacer />
              </HStack>
            )}
            {props.second !== "" && (
              <HStack spacing={4}>
                <Text
                  modifiers={[font({ size: 12, weight: "regular" }), foregroundStyle("#ffffffb3")]}
                >
                  {props.second}
                </Text>
                <Spacer />
              </HStack>
            )}
          </VStack>
        )}
      </VStack>
    </ZStack>
  );
};

export const UnreadWidget = createWidget<UnreadWidgetProps>("UnreadWidget", UnreadWidgetLayout);

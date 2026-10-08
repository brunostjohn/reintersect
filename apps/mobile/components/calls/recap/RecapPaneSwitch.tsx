import type { RecapPane } from "@/components/calls/types";
import { m } from "@reintersect/copy/messages";
import { cn, Text } from "@reintersect/ui-react-native";
import { Platform, Pressable, View } from "react-native";
import { useResolvedScheme } from "@/hooks/useTheme";
import { haptics } from "@/lib/haptics";
import { loadOptionalModule } from "@/lib/optionalNativeModule";

type SwiftUIModule = typeof import("@expo/ui/swift-ui");
type SwiftUIModifiersModule = typeof import("@expo/ui/swift-ui/modifiers");

const SwiftUI =
  Platform.OS === "ios"
    ? loadOptionalModule("ExpoUI", () => ({
        modifiers: require("@expo/ui/swift-ui/modifiers") as SwiftUIModifiersModule,
        ui: require("@expo/ui/swift-ui") as SwiftUIModule,
      }))
    : null;

const PANE_LABELS: Record<RecapPane, () => string> = {
  summary: m.calls_recap_summary_label,
  transcript: m.calls_recap_transcript_label,
  chat: m.calls_recap_chat_label,
};

export interface RecapPaneSwitchProps {
  panes: readonly RecapPane[];
  selection: RecapPane;
  onSelect: (pane: RecapPane) => void;
}

const NativeSegments = ({ panes, selection, onSelect }: RecapPaneSwitchProps) => {
  const scheme = useResolvedScheme();

  if (!SwiftUI) return null;

  const { Host, Picker, Text: SwiftText } = SwiftUI.ui;
  const { pickerStyle, tag } = SwiftUI.modifiers;

  return (
    <Host matchContents={{ vertical: true }} colorScheme={scheme}>
      <Picker
        selection={selection}
        onSelectionChange={(pane: RecapPane) => onSelect(pane)}
        modifiers={[pickerStyle("segmented")]}
      >
        {panes.map((pane) => (
          <SwiftText key={pane} modifiers={[tag(pane)]}>
            {PANE_LABELS[pane]()}
          </SwiftText>
        ))}
      </Picker>
    </Host>
  );
};

const FallbackSegments = ({ panes, selection, onSelect }: RecapPaneSwitchProps) => (
  <View accessibilityRole="tablist" className="h-8 flex-row rounded-[9px] bg-muted p-0.5">
    {panes.map((pane) => (
      <Pressable
        key={pane}
        accessibilityRole="tab"
        accessibilityState={{ selected: selection === pane }}
        onPress={() => onSelect(pane)}
        hitSlop={{ bottom: 6, top: 6 }}
        className={cn(
          "flex-1 items-center justify-center rounded-[7px]",
          selection === pane && "bg-cell shadow-sm",
        )}
        style={{ borderCurve: "continuous" }}
      >
        <Text
          numberOfLines={1}
          className={cn(
            "font-semibold text-footnote",
            selection === pane ? "text-foreground" : "text-muted-foreground",
          )}
        >
          {PANE_LABELS[pane]()}
        </Text>
      </Pressable>
    ))}
  </View>
);

export const RecapPaneSwitch = (props: RecapPaneSwitchProps) => {
  const select = (pane: RecapPane) => {
    if (pane === props.selection) return;
    haptics.select();
    props.onSelect(pane);
  };

  return (
    <View testID="recapPaneSwitch">
      {SwiftUI ? (
        <NativeSegments {...props} onSelect={select} />
      ) : (
        <FallbackSegments {...props} onSelect={select} />
      )}
    </View>
  );
};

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

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
}

interface SegmentsProps<T extends string> {
  options: ReadonlyArray<SegmentedOption<T>>;
  selection: T;
  onSelect: (value: T) => void;
}

const NativeSegments = <T extends string>({ options, selection, onSelect }: SegmentsProps<T>) => {
  const scheme = useResolvedScheme();

  if (!SwiftUI) return null;

  const { Host, Picker, Text: SwiftText } = SwiftUI.ui;
  const { pickerStyle, tag } = SwiftUI.modifiers;

  return (
    <Host matchContents={{ vertical: true }} colorScheme={scheme}>
      <Picker
        selection={selection}
        onSelectionChange={(value: T) => onSelect(value)}
        modifiers={[pickerStyle("segmented")]}
      >
        {options.map((option) => (
          <SwiftText key={option.value} modifiers={[tag(option.value)]}>
            {option.label}
          </SwiftText>
        ))}
      </Picker>
    </Host>
  );
};

const FallbackSegments = <T extends string>({ options, selection, onSelect }: SegmentsProps<T>) => (
  <View accessibilityRole="tablist" className="h-8 flex-row rounded-[9px] bg-muted p-0.5">
    {options.map((option) => (
      <Pressable
        key={option.value}
        accessibilityRole="tab"
        accessibilityState={{ selected: selection === option.value }}
        onPress={() => onSelect(option.value)}
        hitSlop={{ bottom: 6, top: 6 }}
        className={cn(
          "flex-1 items-center justify-center rounded-[7px]",
          selection === option.value && "bg-cell shadow-sm",
        )}
        style={{ borderCurve: "continuous" }}
      >
        <Text
          numberOfLines={1}
          className={cn(
            "font-semibold text-footnote",
            selection === option.value ? "text-foreground" : "text-muted-foreground",
          )}
        >
          {option.label}
        </Text>
      </Pressable>
    ))}
  </View>
);

export interface SegmentedControlProps<T extends string> extends SegmentsProps<T> {
  testID?: string;
  className?: string;
}

export const SegmentedControl = <T extends string>({
  testID,
  className,
  ...props
}: SegmentedControlProps<T>) => {
  const select = (value: T) => {
    if (value === props.selection) return;
    haptics.select();
    props.onSelect(value);
  };

  return (
    <View testID={testID} className={className}>
      {SwiftUI ? (
        <NativeSegments {...props} onSelect={select} />
      ) : (
        <FallbackSegments {...props} onSelect={select} />
      )}
    </View>
  );
};

import type { ChoiceAppearanceProps } from "./types";
import { cn, Text } from "@reintersect/ui-react-native";
import { Array } from "effect";
import { View } from "react-native";
import { BlockLabel } from "@/components/blocks/core/BlockLabel";
import { ChoicePressable, choiceCountText } from "./ChoiceOption";

export const ChoiceSegments = ({ options, selected, inputs }: ChoiceAppearanceProps) => (
  <View className="w-full min-w-0 flex-row gap-0.5 rounded-lg bg-foreground/[0.06] p-0.5">
    {options.map((option) => {
      const checked = Array.contains(selected, option.value);
      const leading = option.result?.leading === true;

      return (
        <ChoicePressable
          key={option.value}
          option={option}
          checked={checked}
          inputs={inputs}
          className={cn(
            "min-h-10 min-w-0 flex-1 basis-0 flex-row items-center justify-center gap-1.5 rounded-md px-2 py-1",
            checked && "bg-background",
          )}
        >
          {checked ? (
            <View
              pointerEvents="none"
              className="absolute inset-0 rounded-md border border-foreground/10"
            />
          ) : null}
          <BlockLabel
            labelRole="option"
            text={option.label}
            className={cn(
              "text-center text-[13px]",
              checked || leading ? "text-foreground" : "text-muted-foreground",
              leading && "font-medium",
            )}
          />
          {option.result ? (
            <Text className="text-muted-foreground text-xs tabular-nums">
              {choiceCountText(option.result)}
            </Text>
          ) : null}
        </ChoicePressable>
      );
    })}
  </View>
);

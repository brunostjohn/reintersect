import type { ChoiceAppearanceProps } from "./types";
import { cn, Text } from "@reintersect/ui-react-native";
import { Array } from "effect";
import { Check } from "lucide-react-native";
import { View } from "react-native";
import { BlockLabel } from "@/components/blocks/core/BlockLabel";
import { Icon } from "@/components/native/Icon";
import { ChoicePressable, choiceCountText } from "./ChoiceOption";

export const ChoiceChips = ({ options, selected, inputs }: ChoiceAppearanceProps) => (
  <View className="min-w-0 flex-row flex-wrap gap-1.5">
    {options.map((option) => {
      const checked = Array.contains(selected, option.value);

      return (
        <ChoicePressable
          key={option.value}
          option={option}
          checked={checked}
          inputs={inputs}
          className={cn(
            "min-h-10 max-w-full flex-row items-center gap-1.5 rounded-full border px-3 py-1.5",
            checked ? "border-foreground/40 bg-foreground/[0.08]" : "border-border",
            inputs?.enabled && "active:bg-foreground/[0.05]",
          )}
        >
          {checked ? <Icon icon={Check} size={14} tone="label" /> : null}
          <BlockLabel
            labelRole="option"
            text={option.label}
            className={cn(
              "text-[13px]",
              checked ? "text-foreground" : "text-foreground/85",
              option.result?.leading && "font-medium",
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

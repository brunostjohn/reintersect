import { cn, Text } from "@reintersect/ui-react-native";
import { Pressable, View } from "react-native";
import { haptics } from "@/lib/haptics";

export interface RadioOption<Value extends string> {
  value: Value;
  title: string;
  description?: string;
}

export interface RadioGroupProps<Value extends string> {
  options: ReadonlyArray<RadioOption<Value>>;
  value: Value;
  onChange: (value: Value) => void;
  disabled?: boolean;
  testID?: string;
}

export const RadioGroup = <Value extends string>({
  options,
  value,
  onChange,
  disabled = false,
  testID,
}: RadioGroupProps<Value>) => (
  <View testID={testID} accessibilityRole="radiogroup" className="gap-1">
    {options.map((option) => {
      const selected = option.value === value;
      return (
        <Pressable
          key={option.value}
          testID={testID === undefined ? undefined : `${testID}-${option.value}`}
          disabled={disabled}
          onPress={() => {
            if (selected) return;
            haptics.select();
            onChange(option.value);
          }}
          accessibilityRole="radio"
          accessibilityLabel={option.title}
          accessibilityHint={option.description}
          accessibilityState={{ checked: selected, disabled }}
          className={cn("flex-row gap-3 py-2 active:opacity-60", disabled && "opacity-50")}
        >
          <View className="h-5 justify-center">
            <View className="size-4 items-center justify-center rounded-full border border-foreground">
              {selected ? <View className="size-2.5 rounded-full bg-foreground" /> : null}
            </View>
          </View>
          <View className="min-w-0 flex-1 gap-0.5">
            <Text className="font-medium text-[15px] leading-5">{option.title}</Text>
            {option.description === undefined ? null : (
              <Text className="text-[13px] text-muted-foreground leading-[18px]">
                {option.description}
              </Text>
            )}
          </View>
        </Pressable>
      );
    })}
  </View>
);

import type { LucideIcon } from "lucide-react-native";
import { m } from "@reintersect/copy/messages";
import { cn, Text } from "@reintersect/ui-react-native";
import { Globe, Lock } from "lucide-react-native";
import { Pressable, View } from "react-native";
import { FormField } from "@/components/native/FormField";
import { Icon } from "@/components/native/Icon";
import { haptics } from "@/lib/haptics";

export type CircleVisibilityChoice = "public" | "private";

export interface VisibilityTitles {
  public: string;
  private: string;
}

export interface VisibilityOptionsProps {
  value: CircleVisibilityChoice;
  onChange: (value: CircleVisibilityChoice) => void;
  disabled?: boolean;
  testID?: string;
  titles?: VisibilityTitles;
}

export interface ChoiceTileProps {
  testID: string;
  icon: LucideIcon;
  title: string;
  description: string;
  selected: boolean;
  disabled: boolean;
  onPress: () => void;
}

export const ChoiceTile = ({
  testID,
  icon,
  title,
  description,
  selected,
  disabled,
  onPress,
}: ChoiceTileProps) => (
  <Pressable
    testID={testID}
    disabled={disabled}
    onPress={() => {
      if (selected) return;
      haptics.select();
      onPress();
    }}
    accessibilityRole="radio"
    accessibilityLabel={title}
    accessibilityHint={description}
    accessibilityState={{ checked: selected, disabled }}
    className={cn(
      "min-h-[84px] flex-1 justify-between gap-3 rounded-xl border p-3.5 active:opacity-70",
      selected ? "border-foreground bg-accent" : "border-border",
      disabled && "opacity-50",
    )}
    style={{ borderCurve: "continuous" }}
  >
    <View className="flex-row items-start justify-between">
      <Icon icon={icon} size={20} tone={selected ? "label" : "secondary"} />
      <View
        className={cn(
          "size-[18px] items-center justify-center rounded-full border-[1.5px]",
          selected ? "border-foreground" : "border-muted-foreground/40",
        )}
      >
        {selected ? <View className="size-2 rounded-full bg-foreground" /> : null}
      </View>
    </View>
    <Text className="font-medium text-[15px] leading-5">{title}</Text>
  </Pressable>
);

export const VisibilityOptions = ({
  value,
  onChange,
  disabled = false,
  testID,
  titles = {
    public: m.mentions_circle_card_open(),
    private: m.mobile_settings_access_closed_circle(),
  },
}: VisibilityOptionsProps) => (
  <FormField
    testID={testID}
    label={m.sidebar_circles_form_visibility_label()}
    helper={
      value === "public"
        ? m.sidebar_circles_form_open_description()
        : m.sidebar_circles_form_closed_description()
    }
  >
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={m.sidebar_circles_form_visibility_label()}
      className="flex-row gap-3"
    >
      <ChoiceTile
        testID="visibilityOptionPublic"
        icon={Globe}
        title={titles.public}
        description={m.sidebar_circles_form_open_description()}
        selected={value === "public"}
        disabled={disabled}
        onPress={() => onChange("public")}
      />
      <ChoiceTile
        testID="visibilityOptionPrivate"
        icon={Lock}
        title={titles.private}
        description={m.sidebar_circles_form_closed_description()}
        selected={value === "private"}
        disabled={disabled}
        onPress={() => onChange("private")}
      />
    </View>
  </FormField>
);

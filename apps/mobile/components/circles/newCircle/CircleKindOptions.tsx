import type { TeamKind } from "@reintersect/effect/schema";
import { m } from "@reintersect/copy/messages";
import { cn, Text } from "@reintersect/ui-react-native";
import { Pressable, View } from "react-native";
import { haptics } from "@/lib/haptics";

interface KindRowProps {
  readonly kind: TeamKind;
  readonly label: string;
  readonly hint: string;
  readonly selected: boolean;
  readonly disabled: boolean;
  readonly separator: boolean;
  readonly onSelect: (kind: TeamKind) => void;
}

const KindRow = ({ kind, label, hint, selected, disabled, separator, onSelect }: KindRowProps) => (
  <Pressable
    testID={`newCircleKind-${kind}`}
    disabled={disabled}
    onPress={() => {
      if (selected) return;
      haptics.select();
      onSelect(kind);
    }}
    accessibilityRole="radio"
    accessibilityLabel={label}
    accessibilityHint={hint}
    accessibilityState={{ checked: selected, disabled }}
    className={cn(
      "flex-row items-start gap-3 p-4 active:bg-muted",
      separator && "border-border/70 border-t",
      disabled && "opacity-50",
    )}
  >
    <View className="mt-0.5 size-4 shrink-0 items-center justify-center rounded-full border border-primary">
      {selected ? <View className="size-2.5 rounded-full bg-primary" /> : null}
    </View>
    <View className="min-w-0 flex-1 gap-1">
      <Text className="font-medium text-sm">{label}</Text>
      <Text className="text-muted-foreground text-sm">{hint}</Text>
    </View>
  </Pressable>
);

export interface CircleKindOptionsProps {
  readonly value: TeamKind;
  readonly onChange: (value: TeamKind) => void;
  readonly disabled: boolean;
}

export const CircleKindOptions = ({ value, onChange, disabled }: CircleKindOptionsProps) => (
  <View testID="newCircleKind" className="mx-4 mt-6 gap-3">
    <Text className="font-medium text-sm">{m.sidebar_circles_form_style_label()}</Text>
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={m.sidebar_circles_form_style_label()}
      className="overflow-hidden rounded-xl border border-muted-foreground/20"
      style={{ borderCurve: "continuous" }}
    >
      <KindRow
        kind="chat"
        label={m.sidebar_circles_form_style_chat_label()}
        hint={m.sidebar_circles_form_style_chat_hint()}
        selected={value === "chat"}
        disabled={disabled}
        separator={false}
        onSelect={onChange}
      />
      <KindRow
        kind="posts"
        label={m.sidebar_circles_form_style_posts_label()}
        hint={m.sidebar_circles_form_style_posts_hint()}
        selected={value === "posts"}
        disabled={disabled}
        separator
        onSelect={onChange}
      />
    </View>
  </View>
);

import type { WhenTypedChoice } from "@/components/time/types";
import type { ClearAfter } from "./types";
import { m } from "@reintersect/copy/messages";
import { MEMBER_STATUS_UNTIL_MAX } from "@reintersect/effect/schema";
import { Text } from "@reintersect/ui-react-native";
import { Array } from "effect";
import { ChevronDown } from "lucide-react-native";
import { useState } from "react";
import { View } from "react-native";
import { NativeDropdown } from "@/components/menus/NativeDropdown";
import { Icon } from "@/components/native/Icon";
import { useWhenField } from "@/components/time/useWhenField";
import { WhenField } from "@/components/time/WhenField";
import { clearAfterLabel } from "./statusChoices";
import { clearAfterOptions, TYPED_UNTIL } from "./statusTiming";

const TRIGGER_STYLE = { alignSelf: "stretch" } as const;

interface TypedUntilFieldProps {
  readonly onSubmit: (choice: WhenTypedChoice) => void;
}

const TypedUntilField = ({ onSubmit }: TypedUntilFieldProps) => {
  const field = useWhenField({ max: MEMBER_STATUS_UNTIL_MAX });

  return (
    <WhenField
      field={field}
      label={m.member_status_until_input_label()}
      placeholder={m.member_status_until_input_placeholder()}
      tooFar={m.member_status_until_too_far()}
      onSubmit={onSubmit}
      autoFocus
      testID="customStatusUntilField"
    />
  );
};

export interface ClearAfterFieldProps {
  readonly clearAfter: ClearAfter;
  readonly keptUntil: number | null;
  readonly typedUntil: number | null;
  readonly onChoose: (option: ClearAfter) => void;
  readonly onTyped: (until: number) => void;
}

export const ClearAfterField = ({
  clearAfter,
  keptUntil,
  typedUntil,
  onChoose,
  onTyped,
}: ClearAfterFieldProps) => {
  const [typing, setTyping] = useState(false);
  const labelOf = (option: ClearAfter) => clearAfterLabel({ option, keptUntil, typedUntil });
  const current = labelOf(clearAfter);

  const items = [
    {
      inline: true,
      label: "",
      submenu: Array.map(clearAfterOptions(keptUntil), (option) => ({
        label: labelOf(option),
        checked: option === clearAfter,
        onPress: () => {
          setTyping(false);
          onChoose(option);
        },
      })),
    },
    {
      inline: true,
      label: "",
      submenu: [
        {
          label: m.mobile_status_until_custom(),
          checked: clearAfter === TYPED_UNTIL,
          onPress: () => setTyping(true),
        },
      ],
    },
  ];

  return (
    <View className="gap-2">
      <Text className="font-medium text-foreground text-sm">{m.member_status_clear_after()}</Text>
      <NativeDropdown items={items} style={TRIGGER_STYLE}>
        <View
          testID="customStatusClearAfter"
          accessible
          accessibilityRole="button"
          accessibilityLabel={m.member_status_clear_after()}
          accessibilityValue={{ text: current }}
          className="h-11 flex-row items-center justify-between gap-2 rounded-md border border-foreground/10 bg-foreground/5 px-3"
        >
          <Text numberOfLines={1} className="min-w-0 flex-1 text-[16px] text-foreground">
            {current}
          </Text>
          <Icon icon={ChevronDown} size={16} tone="secondary" />
        </View>
      </NativeDropdown>
      {typing ? (
        <TypedUntilField
          onSubmit={({ untilMs }) => {
            setTyping(false);
            onTyped(untilMs);
          }}
        />
      ) : null}
    </View>
  );
};

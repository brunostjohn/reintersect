import type { ChatPromise } from "@/components/chat/model/promises";
import type { NativeMenuItem } from "@/components/native/types";
import { m } from "@reintersect/copy/messages";
import { cn, Text } from "@reintersect/ui-react-native";
import { ChevronDown } from "lucide-react-native";
import { View } from "react-native";
import { phaseToneColor } from "@/components/chat/rows/statusVisuals";
import { NativeDropdown } from "@/components/menus/NativeDropdown";
import { Icon } from "@/components/native/Icon";
import { useResolvedScheme, useTheme } from "@/hooks/useTheme";
import { PromiseMachineChip } from "./PromiseMachineChip";
import {
  PROMISE_CHIP_CLASS,
  PROMISE_GLYPH_SIZE,
  PROMISE_GLYPHS,
  PROMISE_HIT_SLOP,
  PROMISE_TEXT_CLASS,
} from "./promiseChipParts";
import { isPromiseOverdue, promiseLabel, promiseMachineLabel } from "./promiseLabels";
import { closedChangeOf, movedChangeOf } from "./promiseMachine";

export interface PromiseChipProps {
  readonly promise: ChatPromise;
  readonly now: number;
  readonly onDone: (promise: ChatPromise) => void;
  readonly onDrop: (promise: ChatPromise) => void;
  readonly onReopen: (promise: ChatPromise) => void;
  readonly onWhy: (promise: ChatPromise) => void;
}

export const PromiseChip = ({
  promise,
  now,
  onDone,
  onDrop,
  onReopen,
  onWhy,
}: PromiseChipProps) => {
  const scheme = useResolvedScheme();
  const theme = useTheme();
  const label = promiseLabel(promise, now);
  const closedByReintersect = closedChangeOf(promise.machine);

  if (closedByReintersect !== null) {
    return (
      <PromiseMachineChip
        promise={promise}
        label={label}
        onWhy={() => onWhy(promise)}
        onReopen={promise.canReopen ? () => onReopen(promise) : undefined}
      />
    );
  }

  const overdue = isPromiseOverdue(promise, now);
  const moved = movedChangeOf(promise.machine);
  const movedNote =
    moved === null ? null : promiseMachineLabel({ change: moved, dueAt: promise.dueAt, now });
  const glyphColor = overdue
    ? phaseToneColor({ phase: "waiting", scheme, mutedForeground: theme.mutedForeground })
    : undefined;
  const content = (
    <>
      <Icon
        icon={PROMISE_GLYPHS[promise.state]}
        size={PROMISE_GLYPH_SIZE}
        tone="secondary"
        color={glyphColor}
      />
      <Text
        numberOfLines={1}
        className={cn(PROMISE_TEXT_CLASS, overdue ? "text-foreground/80" : "text-muted-foreground")}
      >
        {label}
      </Text>
    </>
  );

  const about = movedNote === null ? promise.text : [promise.text, movedNote].join("\n");

  if (!(promise.own && promise.state === "open")) {
    return (
      <View
        accessible
        accessibilityLabel={m.dm_extras_promise_menu_label()}
        accessibilityValue={{ text: label }}
        accessibilityHint={promise.state === "open" ? about : undefined}
        className={PROMISE_CHIP_CLASS}
        testID={`chatPromise-${promise.id}`}
      >
        {content}
      </View>
    );
  }

  const items: ReadonlyArray<NativeMenuItem> = [
    { label: m.dm_extras_promise_action_done(), icon: "check", onPress: () => onDone(promise) },
    { label: m.dm_extras_promise_action_drop(), icon: "x", onPress: () => onDrop(promise) },
  ];

  return (
    <NativeDropdown items={items} label={about}>
      <View
        accessibilityRole="button"
        accessibilityLabel={m.dm_extras_promise_menu_label()}
        accessibilityValue={{ text: label }}
        hitSlop={PROMISE_HIT_SLOP}
        className={cn(PROMISE_CHIP_CLASS, "pr-1.5")}
        testID={`chatPromise-${promise.id}`}
      >
        {content}
        <View className="opacity-60">
          <Icon icon={ChevronDown} size={PROMISE_GLYPH_SIZE} tone="secondary" />
        </View>
      </View>
    </NativeDropdown>
  );
};

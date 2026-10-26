import type { ActivityEntry } from "./types";
import type { ActivityActions } from "./useActivityActions";
import { m } from "@reintersect/copy/messages";
import { cn, Text } from "@reintersect/ui-react-native";
import { AlarmClock, ArrowUpRight, Mail, Trash2 } from "lucide-react-native";
import { Pressable, View } from "react-native";
import { NativeDropdown } from "@/components/menus/NativeDropdown";
import { Icon } from "@/components/native/Icon";
import { activitySnoozeItems } from "./activityMenu";
import { snoozeLabel } from "./activityReasons";

const SHEET_ICON_SIZE = 18;

const SHEET_ICON_STROKE = 2;

interface SheetIconButtonProps {
  readonly icon: typeof Trash2;
  readonly label: string;
  readonly testID: string;
  readonly disabled?: boolean;
  readonly onPress?: () => void;
}

const SheetIconButton = ({ icon, label, testID, disabled, onPress }: SheetIconButtonProps) => (
  <Pressable
    testID={testID}
    accessibilityRole="button"
    accessibilityLabel={label}
    accessibilityState={{ disabled: disabled === true }}
    disabled={disabled}
    onPress={onPress}
    className={cn(
      "size-11 items-center justify-center rounded-full active:bg-muted",
      disabled && "opacity-40",
    )}
  >
    <Icon icon={icon} size={SHEET_ICON_SIZE} strokeWidth={SHEET_ICON_STROKE} tone="secondary" />
  </Pressable>
);

export interface ActivitySheetOpenTarget {
  readonly label: string;
  readonly onPress: () => void;
}

export interface ActivitySheetHeaderProps {
  readonly title: string;
  readonly titleLines: number;
  readonly entry: ActivityEntry;
  readonly actions: ActivityActions;
  readonly open: ActivitySheetOpenTarget | null;
  readonly onClose: () => void;
  readonly closeThen: (next: () => void) => void;
  readonly onCustomSnooze: (entry: ActivityEntry) => void;
}

export const ActivitySheetHeader = ({
  title,
  titleLines,
  entry,
  actions,
  open,
  onClose,
  closeThen,
  onCustomSnooze,
}: ActivitySheetHeaderProps) => (
  <View className="flex-row items-start gap-3 pt-3 pr-[3px] pb-1 pl-4">
    <Text
      accessibilityRole="header"
      numberOfLines={titleLines}
      className="min-w-0 flex-1 py-[11px] font-semibold text-[17px] leading-[22px]"
    >
      {title}
    </Text>
    <View className="flex-row items-center">
      {open === null ? null : (
        <>
          <SheetIconButton
            icon={ArrowUpRight}
            label={open.label}
            testID="activitySheetOpen"
            onPress={open.onPress}
          />
          <View className="h-5 w-px bg-border" />
        </>
      )}
      <SheetIconButton
        icon={Mail}
        label={m.activity_mark_unread()}
        testID="activitySheetMarkUnread"
        disabled={entry.unread || entry.deleted}
        onPress={() => {
          actions.markUnread(entry);
          onClose();
        }}
      />
      {entry.deleted ? (
        <SheetIconButton
          icon={AlarmClock}
          label={snoozeLabel(entry)}
          testID="activitySheetSnooze"
          disabled
          onPress={() => undefined}
        />
      ) : (
        <NativeDropdown
          label={snoozeLabel(entry)}
          items={activitySnoozeItems({
            entry,
            actions,
            onCustomSnooze: (target) => closeThen(() => onCustomSnooze(target)),
            onSnoozed: onClose,
          })}
        >
          <View
            testID="activitySheetSnooze"
            accessibilityRole="button"
            accessibilityLabel={snoozeLabel(entry)}
            className="size-11 items-center justify-center rounded-full"
          >
            <Icon
              icon={AlarmClock}
              size={SHEET_ICON_SIZE}
              strokeWidth={SHEET_ICON_STROKE}
              tone="secondary"
            />
          </View>
        </NativeDropdown>
      )}
      <SheetIconButton
        icon={Trash2}
        label={m.activity_delete()}
        testID="activitySheetDelete"
        disabled={entry.deleted}
        onPress={() => {
          actions.remove(entry);
          onClose();
        }}
      />
    </View>
  </View>
);

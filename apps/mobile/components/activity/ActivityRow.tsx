import type { ActivityItemRow } from "@reintersect/zero";
import type { ActivityEntry } from "./types";
import type { ActivityActions } from "./useActivityActions";
import { m } from "@reintersect/copy/messages";
import { cn, Text } from "@reintersect/ui-react-native";
import { Pressable, View } from "react-native";
import { RowMenuButton } from "@/components/circlesAll/AllListRowParts";
import { NativeContextMenu } from "@/components/native/NativeContextMenu";
import { clockTime } from "@/lib/calendarTime";
import { ActivityFace, ActivitySubjectGlyph } from "./ActivityGlyphs";
import { activityEntryOf, namesCircleBesideTitle } from "./activityEntry";
import { activityRowMenu } from "./activityMenu";
import { reasonText, untitledLabel } from "./activityReasons";
import { rememberActivityRow } from "./activityRowSeeds";
import { useChatMessageCard, useDmPartner, useNamedActivityEntry } from "./useActivitySubject";

export interface ActivityRowContext {
  readonly actions: ActivityActions;
  readonly onOpen: (entry: ActivityEntry) => void;
  readonly onPreload: (entry: ActivityEntry) => void;
  readonly onCustomSnooze: (entry: ActivityEntry) => void;
}

export interface ActivityRowProps {
  row: ActivityItemRow;
  context: ActivityRowContext;
}

export const ActivityRow = ({ row, context }: ActivityRowProps) => {
  const relatedCard = useChatMessageCard(row);
  const source = activityEntryOf({ ...row, relatedCard });
  const named = useNamedActivityEntry(source);
  const partner = useDmPartner(source);
  const entry = named.entry ?? source;
  const unread = entry.state === "new";
  const title = entry.title ?? partner?.name ?? untitledLabel(entry.subjectKind);
  const person = entry.actor?.id === partner?.id ? null : entry.actor;
  const reason = reasonText(entry);
  const circle = entry.circle !== null && namesCircleBesideTitle(entry) ? entry.circle : null;
  const items = activityRowMenu({
    entry,
    promise: named.promise,
    actions: context.actions,
    onCustomSnooze: context.onCustomSnooze,
  });

  return (
    <NativeContextMenu items={items} title={title}>
      <Pressable
        testID="activityRow"
        accessibilityRole="button"
        accessibilityLabel={[title, reason, unread ? m.activity_unread() : null]
          .filter(Boolean)
          .join(", ")}
        onPress={() => {
          rememberActivityRow(row);
          context.onOpen(entry);
        }}
        onPressIn={() => context.onPreload(entry)}
        className="flex-row items-center gap-1 rounded-lg px-2.5 py-[5px] active:bg-muted/40"
      >
        <View className="min-w-0 flex-1 flex-row gap-3">
          <View className="h-5 w-3.5 items-center justify-center">
            {partner === null ? (
              <ActivitySubjectGlyph entry={entry} />
            ) : (
              <ActivityFace person={partner} />
            )}
          </View>
          <View className="min-w-0 flex-1 gap-0.5">
            <View className="h-5 flex-row items-center gap-1.5">
              <Text
                numberOfLines={1}
                className={cn(
                  "min-w-0 flex-1 text-[13px] leading-5",
                  unread ? "font-semibold text-foreground" : "font-medium",
                  !unread && (entry.titleByMachine ? "text-foreground/75" : "text-foreground"),
                )}
              >
                {title}
              </Text>
              {unread ? (
                <View className="size-1.5 rounded-full bg-brand-600 dark:bg-brand-300" />
              ) : null}
              <Text className="text-muted-foreground text-xs tabular-nums">
                {clockTime(entry.lastEventAt)}
              </Text>
            </View>
            <View className="h-4 min-w-0 flex-row items-center gap-1.5">
              {person === null ? null : <ActivityFace person={person} />}
              <Text
                numberOfLines={1}
                className="min-w-0 shrink text-muted-foreground text-xs leading-4"
              >
                {reason}
              </Text>
              {circle === null ? null : (
                <Text
                  numberOfLines={1}
                  className="shrink-0 text-muted-foreground text-xs leading-4"
                >
                  {`· ${circle.emoji} ${circle.name}`}
                </Text>
              )}
            </View>
          </View>
        </View>
        <RowMenuButton
          items={items}
          title={title}
          accessibilityLabel={m.common_a11y_actions_for({ name: title })}
        />
      </Pressable>
    </NativeContextMenu>
  );
};

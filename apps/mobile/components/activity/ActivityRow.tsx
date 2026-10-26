import type { ActivityItemRow } from "@reintersect/zero";
import type { AccessibilityActionEvent } from "react-native";
import type { ActivityEntry } from "./types";
import type { ActivityActions } from "./useActivityActions";
import { m } from "@reintersect/copy/messages";
import { cn, Text } from "@reintersect/ui-react-native";
import { Hand } from "lucide-react-native";
import { Pressable, View } from "react-native";
import { Icon } from "@/components/native/Icon";
import { NativeContextMenu } from "@/components/native/NativeContextMenu";
import { useTheme } from "@/hooks/useTheme";
import { ActivityFace, ActivitySubjectGlyph } from "./ActivityGlyphs";
import { activityEntryOf, namesCircleBesideTitle } from "./activityEntry";
import { activityRowMenu } from "./activityMenu";
import { needsYouLabel, reasonText, SNOOZE_PRESETS, untitledLabel } from "./activityReasons";
import { rememberActivityRow } from "./activityRowSeeds";
import { activityRowTime } from "./activityTime";
import { useChatMessageCard, useDmPartner, useNamedActivityEntry } from "./useActivitySubject";

export interface ActivityRowContext {
  readonly actions: ActivityActions;
  readonly onOpen: (entry: ActivityEntry) => void;
  readonly onPreload: (entry: ActivityEntry) => void;
}

export interface ActivityRowProps {
  row: ActivityItemRow;
  context: ActivityRowContext;
}

interface ActivityRowDetailsProps {
  entry: ActivityEntry;
  person: ActivityEntry["actor"];
  reason: string;
  circle: ActivityEntry["circle"];
}

const NEEDS_YOU_ICON_SIZE = 14;

const NeedsYouIcon = ({ label }: { label: string }) => {
  const theme = useTheme();

  return (
    <View
      testID="activityNeedsYou"
      accessible
      accessibilityRole="image"
      accessibilityLabel={label}
      className="size-4 shrink-0 items-center justify-center"
    >
      <Icon icon={Hand} size={NEEDS_YOU_ICON_SIZE} color={theme.foreground} />
    </View>
  );
};

const ActivityRowDetails = ({ entry, person, reason, circle }: ActivityRowDetailsProps) => (
  <>
    <View className="h-4 min-w-0 flex-row items-center gap-1.5">
      {person === null ? null : <ActivityFace person={person} />}
      <Text numberOfLines={1} className="min-w-0 shrink text-muted-foreground text-xs leading-4">
        {reason}
      </Text>
      {circle === null ? null : (
        <Text
          testID="activityRowCircle"
          numberOfLines={1}
          className="ml-auto max-w-[40%] shrink-0 text-muted-foreground text-xs leading-4"
        >
          {`${circle.emoji} ${circle.name}`}
        </Text>
      )}
    </View>
    {entry.summary === null ? null : (
      <Text
        testID="activitySummary"
        numberOfLines={2}
        className={cn(
          "text-xs leading-4",
          entry.unread ? "text-foreground/80" : "text-muted-foreground",
        )}
      >
        {entry.summary}
      </Text>
    )}
  </>
);

export const ActivityRow = ({ row, context }: ActivityRowProps) => {
  const relatedCard = useChatMessageCard(row);
  const source = activityEntryOf({ ...row, relatedCard });
  const named = useNamedActivityEntry(source);
  const partner = useDmPartner(source);
  const entry = named.entry ?? source;
  const { unread } = entry;
  const title = entry.title ?? partner?.name ?? untitledLabel(entry.subjectKind);
  const reason = reasonText(entry);
  const circle = entry.circle !== null && namesCircleBesideTitle(entry) ? entry.circle : null;
  const items = activityRowMenu({ entry, promise: named.promise, actions: context.actions });
  const accessibilityActions = [
    { name: "read", label: entry.unread ? m.activity_mark_read() : m.activity_mark_unread() },
    ...SNOOZE_PRESETS.map(({ preset, label }) => ({
      name: preset,
      label: m.mobile_activity_snooze_action({ when: label() }),
    })),
    { name: "delete", label: m.activity_delete() },
  ];
  const act = ({ nativeEvent: { actionName } }: AccessibilityActionEvent) => {
    const preset = SNOOZE_PRESETS.find((option) => option.preset === actionName);

    if (preset) context.actions.snooze(entry, { source: "preset", preset: preset.preset });
    else if (actionName === "delete") context.actions.remove(entry);
    else if (actionName === "read" && entry.unread) context.actions.open(entry);
    else if (actionName === "read") context.actions.markUnread(entry);
  };

  return (
    <NativeContextMenu items={items}>
      <Pressable
        testID="activityRow"
        accessibilityRole="button"
        accessibilityLabel={[
          title,
          reason,
          circle === null ? null : circle.name,
          entry.needsYou ? needsYouLabel(entry) : null,
          unread ? m.activity_unread() : null,
        ]
          .filter(Boolean)
          .join(", ")}
        accessibilityHint={m.mobile_activity_row_hint()}
        accessibilityActions={accessibilityActions}
        onAccessibilityAction={act}
        onPress={() => {
          rememberActivityRow(row);
          context.actions.open(entry);
          context.onOpen(entry);
        }}
        onPressIn={() => context.onPreload(entry)}
        className="flex-row items-center gap-1 rounded-lg px-2.5 py-[5px] active:bg-muted/40"
      >
        <View className="min-w-0 flex-1 flex-row gap-3">
          <View className="h-5 w-3.5 items-center justify-center">
            <ActivitySubjectGlyph entry={entry} />
          </View>
          <View className="min-w-0 flex-1 gap-0.5">
            <View className="h-5 flex-row items-center gap-1.5">
              <Text
                numberOfLines={1}
                className={cn(
                  "min-w-0 flex-1 text-[13px] leading-5",
                  unread ? "font-semibold text-foreground" : "font-normal text-muted-foreground",
                )}
              >
                {title}
              </Text>
              {entry.needsYou ? <NeedsYouIcon label={needsYouLabel(entry)} /> : null}
              <Text className="text-muted-foreground text-xs tabular-nums">
                {activityRowTime(entry.lastEventAt, Date.now())}
              </Text>
            </View>
            <ActivityRowDetails
              entry={entry}
              person={entry.actor}
              reason={reason}
              circle={circle}
            />
          </View>
        </View>
      </Pressable>
    </NativeContextMenu>
  );
};

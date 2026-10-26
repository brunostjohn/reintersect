import type { ActivitySnoozePreset } from "@reintersect/effect/schema";
import type { ReactElement } from "react";
import type { NativeIconName } from "@/lib/nativeIcons.generated";
import type { ActivityEntry, ActivitySnoozeChoice } from "./types";
import { m } from "@reintersect/copy/messages";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useRef, useState } from "react";
import { joinCall } from "@/components/calls/joinCall";
import { useTheme } from "@/hooks/useTheme";
import { NATIVE_ICONS } from "@/lib/nativeIcons.generated";
import { ActivitySnoozeSheet } from "./ActivitySnoozeSheet";
import { activityVerbAction } from "./activityHref";
import { reasonText, SNOOZE_PRESETS, VERB_LABELS } from "./activityReasons";
import { useActivityActions } from "./useActivityActions";
import { useActivityItem } from "./useActivityItem";
import { useOpenWhileFocused } from "./useOpenWhenShown";

export interface ActivityItemChrome {
  readonly active: boolean;
  readonly entry: ActivityEntry | undefined;
  readonly subtitle: string | undefined;
  readonly toolbarItems: ReadonlyArray<ReactElement>;
  readonly sheet: ReactElement | null;
}

const SNOOZE_ICONS: Readonly<Partial<Record<ActivitySnoozePreset, NativeIconName>>> = {
  laterToday: "hourglass",
  tomorrow: "alarm-clock",
  nextWeek: "calendar-days",
};

const INACTIVE: ActivityItemChrome = {
  active: false,
  entry: undefined,
  subtitle: undefined,
  toolbarItems: [],
  sheet: null,
};

export const useActivityItemChrome = (): ActivityItemChrome => {
  const router = useRouter();
  const theme = useTheme();
  const { activity } = useLocalSearchParams<{ activity?: string }>();
  const id = typeof activity === "string" && activity.length > 0 ? activity : null;
  const { entry } = useActivityItem(id);
  const actions = useActivityActions();
  const [snoozeOpen, setSnoozeOpen] = useState(false);
  const leaveAfterSheet = useRef(false);

  useOpenWhileFocused(entry, actions.open);

  if (entry === undefined) return INACTIVE;

  const leave = () => {
    if (router.canGoBack()) router.back();
  };

  const remove = () => {
    actions.remove(entry);
    leave();
  };

  const snooze = (choice: ActivitySnoozeChoice) => {
    actions.snooze(entry, choice);
    leave();
  };

  const snoozeFromSheet = (choice: ActivitySnoozeChoice) => {
    actions.snooze(entry, choice);
    leaveAfterSheet.current = true;
  };

  const verb = activityVerbAction(entry);
  const verbButton =
    verb === null || entry.verb === null ? null : (
      <Stack.Toolbar.Button
        key="activity-verb"
        variant="prominent"
        tintColor={theme.brand}
        accessibilityLabel={VERB_LABELS[entry.verb]()}
        onPress={() => void joinCall({ ...verb.call, source: "direct" })}
      >
        {VERB_LABELS[entry.verb]()}
      </Stack.Toolbar.Button>
    );

  return {
    active: true,
    entry,
    subtitle: reasonText(entry),
    toolbarItems: [
      ...(verbButton === null ? [] : [verbButton]),
      <Stack.Toolbar.Button
        key="activity-mark-unread"
        icon={NATIVE_ICONS["circle-dot"]}
        iconRenderingMode="template"
        accessibilityLabel={m.activity_mark_unread()}
        disabled={entry.unread || entry.deleted}
        onPress={() => actions.markUnread(entry)}
      />,
      <Stack.Toolbar.Menu
        key="activity-snooze"
        icon={NATIVE_ICONS["alarm-clock"]}
        iconRenderingMode="template"
        accessibilityLabel={m.activity_snooze_conversation()}
      >
        <Stack.Toolbar.Menu inline>
          {SNOOZE_PRESETS.map(({ preset, label }) => (
            <Stack.Toolbar.MenuAction
              key={preset}
              icon={NATIVE_ICONS[SNOOZE_ICONS[preset] ?? "alarm-clock"]}
              iconRenderingMode="template"
              onPress={() => snooze({ source: "preset", preset })}
            >
              {label()}
            </Stack.Toolbar.MenuAction>
          ))}
        </Stack.Toolbar.Menu>
        <Stack.Toolbar.MenuAction
          icon={NATIVE_ICONS["calendar-clock"]}
          iconRenderingMode="template"
          onPress={() => setSnoozeOpen(true)}
        >
          {m.mobile_activity_snooze_custom()}
        </Stack.Toolbar.MenuAction>
      </Stack.Toolbar.Menu>,
      <Stack.Toolbar.Button
        key="activity-delete"
        icon={NATIVE_ICONS["trash-2"]}
        iconRenderingMode="template"
        accessibilityLabel={m.activity_delete()}
        disabled={entry.deleted}
        onPress={remove}
      />,
    ],
    sheet: (
      <ActivitySnoozeSheet
        open={snoozeOpen}
        onClose={() => setSnoozeOpen(false)}
        onDismiss={() => {
          if (!leaveAfterSheet.current) return;
          leaveAfterSheet.current = false;
          leave();
        }}
        onSnooze={snoozeFromSheet}
      />
    ),
  };
};

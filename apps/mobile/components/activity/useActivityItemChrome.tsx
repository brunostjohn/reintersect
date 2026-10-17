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
import { closesPromise } from "./useActivitySubject";
import { useSeenWhileFocused } from "./useSeenAfterDelay";

export interface ActivityItemChrome {
  readonly active: boolean;
  readonly entry: ActivityEntry | undefined;
  readonly subtitle: string | undefined;
  readonly toolbarItems: ReadonlyArray<ReactElement>;
  readonly sheet: ReactElement | null;
}

const SNOOZE_ICONS: Readonly<Record<ActivitySnoozePreset, NativeIconName>> = {
  laterToday: "hourglass",
  tomorrow: "alarm-clock",
  nextWeek: "calendar-days",
  untilReply: "message-circle-reply",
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
  const { entry, promise } = useActivityItem(id);
  const actions = useActivityActions();
  const [snoozeOpen, setSnoozeOpen] = useState(false);
  const leaveAfterSheet = useRef(false);

  useSeenWhileFocused(entry);

  if (entry === undefined) return INACTIVE;

  const leave = () => {
    if (router.canGoBack()) router.back();
  };

  const done = () => {
    if (closesPromise(entry, promise)) actions.promiseDone(entry);
    else actions.done(entry);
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
        key="activity-done"
        icon={NATIVE_ICONS.check}
        iconRenderingMode="template"
        accessibilityLabel={m.common_actions_done()}
        onPress={done}
      />,
      <Stack.Toolbar.Menu
        key="activity-snooze"
        icon={NATIVE_ICONS["alarm-clock"]}
        iconRenderingMode="template"
        accessibilityLabel={m.activity_snooze()}
      >
        <Stack.Toolbar.Menu inline>
          {SNOOZE_PRESETS.map(({ preset, label }) => (
            <Stack.Toolbar.MenuAction
              key={preset}
              icon={NATIVE_ICONS[SNOOZE_ICONS[preset]]}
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

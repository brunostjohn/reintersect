import type { NativeMenuItem } from "@/components/native/types";
import type { ActivityEntry } from "./types";
import type { ActivityActions } from "./useActivityActions";
import type { ActivityPromiseState } from "./useActivitySubject";
import { m } from "@reintersect/copy/messages";
import { Array } from "effect";
import { SNOOZE_PRESETS } from "./activityReasons";
import { closesPromise } from "./useActivitySubject";

export interface ActivitySnoozeItemsOptions {
  readonly entry: ActivityEntry;
  readonly actions: ActivityActions;
  readonly onCustomSnooze: (entry: ActivityEntry) => void;
  readonly onSnoozed?: () => void;
}

export const activitySnoozeItems = ({
  entry,
  actions,
  onCustomSnooze,
  onSnoozed,
}: ActivitySnoozeItemsOptions): ReadonlyArray<NativeMenuItem> => [
  {
    inline: true,
    label: "",
    submenu: Array.map(SNOOZE_PRESETS, ({ preset, label }) => ({
      label: label(),
      onPress: () => {
        actions.snooze(entry, { source: "preset", preset });
        onSnoozed?.();
      },
    })),
  },
  {
    inline: true,
    label: "",
    submenu: [{ label: m.mobile_activity_snooze_custom(), onPress: () => onCustomSnooze(entry) }],
  },
];

export interface ActivityRowMenuOptions {
  readonly entry: ActivityEntry;
  readonly promise: ActivityPromiseState;
  readonly actions: ActivityActions;
  readonly onCustomSnooze: (entry: ActivityEntry) => void;
}

export const activityRowMenu = ({
  entry,
  promise,
  actions,
  onCustomSnooze,
}: ActivityRowMenuOptions): ReadonlyArray<NativeMenuItem> => [
  {
    label: m.common_actions_done(),
    icon: "check",
    onPress: () =>
      closesPromise(entry, promise) ? actions.promiseDone(entry) : actions.done(entry),
  },
  {
    label: m.activity_snooze(),
    icon: "alarm-clock",
    submenu: activitySnoozeItems({ entry, actions, onCustomSnooze }),
  },
  ...(entry.state === "new"
    ? [
        {
          label: m.mobile_activity_mark_seen(),
          icon: "eye" as const,
          onPress: () => actions.seen(entry.id),
        },
      ]
    : []),
];

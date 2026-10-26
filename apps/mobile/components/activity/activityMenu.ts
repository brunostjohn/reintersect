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
}

export const activitySnoozeSection = (
  entry: ActivityEntry,
  actions: ActivityActions,
): NativeMenuItem => ({
  inline: true,
  label: m.activity_snooze(),
  submenu: Array.map(SNOOZE_PRESETS, ({ preset, label }) => ({
    label: label(),
    onPress: () => actions.snooze(entry, { source: "preset", preset }),
  })),
});

export const activityRowMenu = ({
  entry,
  promise,
  actions,
}: ActivityRowMenuOptions): ReadonlyArray<NativeMenuItem> => [
  ...(closesPromise(entry, promise)
    ? [
        {
          label: m.dm_extras_promise_action_done(),
          icon: "check" as const,
          onPress: () => actions.promiseDone(entry),
        },
      ]
    : []),
  entry.unread
    ? { label: m.activity_mark_read(), icon: "mail-open", onPress: () => actions.open(entry) }
    : {
        label: m.activity_mark_unread(),
        icon: "mail",
        disabled: entry.deleted,
        onPress: () => actions.markUnread(entry),
      },
  { ...activitySnoozeSection(entry, actions), disabled: entry.deleted },
  {
    label: m.activity_delete(),
    icon: "trash-2",
    destructive: true,
    disabled: entry.deleted,
    onPress: () => actions.remove(entry),
  },
];

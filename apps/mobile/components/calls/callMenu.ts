import type { CallMenuActions } from "@/components/calls/types";
import type { NativeDropdownItem } from "@/components/menus/NativeDropdown";
import { m } from "@reintersect/copy/messages";
import { Array, Option } from "effect";

type ActionKey = keyof CallMenuActions;

interface MenuSpec {
  key: ActionKey;
  label: () => string;
  icon: NativeDropdownItem["icon"];
  destructive?: boolean;
}

const MENU_SPECS: readonly MenuSpec[] = [
  { key: "onViewTranscript", label: m.calls_recap_menu_view_transcript, icon: "audio-lines" },
  { key: "onInvite", label: m.calls_recap_menu_invite_people, icon: "user-plus" },
  { key: "onRename", label: m.calls_recap_menu_rename, icon: "pencil-line" },
  { key: "onMove", label: m.calls_recap_menu_move, icon: "calendar-clock" },
  { key: "onCopyLink", label: m.calls_recap_menu_copy_join_link, icon: "link" },
  {
    key: "onEnd",
    label: m.calls_recap_menu_end_for_everyone,
    icon: "phone-off",
    destructive: true,
  },
  {
    key: "onCancel",
    label: m.calls_recap_menu_cancel_call,
    icon: "circle-x",
    destructive: true,
  },
];

export const callMenuItems = (actions: CallMenuActions): NativeDropdownItem[] =>
  Array.filterMap(MENU_SPECS, ({ key, label, icon, destructive }) =>
    Option.map(Option.fromNullable(actions[key]), (onPress) => ({
      label: label(),
      icon,
      destructive,
      onPress,
    })),
  );

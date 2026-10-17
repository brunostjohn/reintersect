import type { NativeMenuItem } from "@/components/native/types";
import type { AppLogEvent } from "./types";
import { m } from "@reintersect/copy/messages";

export interface AppLogMenuOptions {
  readonly event: AppLogEvent;
  readonly writable: boolean;
  readonly expanded: boolean;
  readonly focused: boolean;
  readonly stream: { readonly name: string; readonly subscribed: boolean } | null;
  readonly onAddReaction: () => void;
  readonly onShowReactions: () => void;
  readonly onOpen: () => void;
  readonly onShowInChat: (anchorEntryId: string) => void;
  readonly onCopyLink: () => void;
  readonly onMove: () => void;
  readonly onToggleExpanded: () => void;
  readonly onToggleFocus: () => void;
  readonly onToggleSubscribed: () => void;
}

const group = (submenu: ReadonlyArray<NativeMenuItem>): NativeMenuItem => ({
  label: "",
  inline: true,
  submenu,
});

const threadItems = ({
  event,
  onOpen,
  onShowInChat,
  onCopyLink,
  onMove,
}: AppLogMenuOptions): ReadonlyArray<NativeMenuItem> => {
  const { anchorEntryId } = event.thread;

  if (!event.thread.moved) {
    return [{ label: m.circles_apps_log_move(), icon: "arrow-right", onPress: onMove }];
  }

  return [
    {
      label: m.circle_chat_stream_action_open_conversation(),
      icon: "panel-right-open",
      onPress: onOpen,
    },
    ...(anchorEntryId === null
      ? []
      : [
          {
            label: m.circle_chat_stream_action_show_in_chat(),
            icon: "message-square-text" as const,
            onPress: () => onShowInChat(anchorEntryId),
          },
        ]),
    { label: m.common_actions_copy_link(), icon: "link", onPress: onCopyLink },
  ];
};

export const appLogMenuItems = (options: AppLogMenuOptions): ReadonlyArray<NativeMenuItem> => {
  const { event, writable, expanded, focused, stream } = options;
  const first: ReadonlyArray<NativeMenuItem> = [
    ...(writable
      ? [
          {
            label: m.common_actions_add_reaction(),
            icon: "smile-plus" as const,
            onPress: options.onAddReaction,
          },
        ]
      : []),
    ...(event.reactions.length === 0
      ? []
      : [
          {
            label: m.mobile_chat_message_reactions(),
            icon: "users" as const,
            onPress: options.onShowReactions,
          },
        ]),
    ...threadItems(options),
    ...(event.expandable
      ? [
          {
            label: expanded ? m.circles_apps_log_collapse() : m.circles_apps_log_expand(),
            icon: expanded ? ("chevron-up" as const) : ("chevron-down" as const),
            onPress: options.onToggleExpanded,
          },
        ]
      : []),
  ];
  const focus: NativeMenuItem = {
    label: focused ? m.circles_apps_log_unfocus() : m.circles_apps_log_focus(),
    icon: focused ? "list" : "list-filter",
    onPress: options.onToggleFocus,
  };
  const subscription =
    stream === null
      ? []
      : [
          group([
            {
              label: stream.subscribed
                ? m.circles_apps_log_unsubscribe({ name: stream.name })
                : m.circles_apps_log_subscribe({ name: stream.name }),
              icon: stream.subscribed ? ("bell-off" as const) : ("bell" as const),
              onPress: options.onToggleSubscribed,
            },
          ]),
        ];

  return [group(first), group([focus]), ...subscription];
};

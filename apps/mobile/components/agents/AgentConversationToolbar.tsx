import type { ActivityItemChrome } from "@/components/activity";
import type { ActionConversation } from "@/components/agents/agentConversationActions";
import type { NativeIconName } from "@/lib/nativeIcons.generated";
import { m } from "@reintersect/copy/messages";
import { Stack } from "expo-router";
import {
  CAN_PROMPT_RENAME,
  useAgentConversationActions,
} from "@/components/agents/agentConversationActions";
import { useFavouriteActions } from "@/hooks/useFavouriteActions";
import { NATIVE_ICONS } from "@/lib/nativeIcons.generated";
import { showToast } from "@/lib/toast";

export interface AgentConversationToolbarProps {
  conversation: ActionConversation;
  isOwner: boolean;
  canRename: boolean;
  canCompact: boolean;
  activity: ActivityItemChrome;
  onShare: () => void;
  onOpenPanel?: () => void;
  onCompact: () => Promise<void>;
  onDeleted: () => void;
}

interface MenuEntry {
  key: string;
  label: string;
  icon: NativeIconName;
  onPress: () => void;
}

type ConversationActions = ReturnType<typeof useAgentConversationActions>;

interface ToggleEntryOptions {
  key: string;
  on: boolean;
  onEntry: Omit<MenuEntry, "key" | "onPress">;
  offEntry: Omit<MenuEntry, "key" | "onPress">;
  onPress: () => void;
}

const toggleEntry = (options: ToggleEntryOptions): MenuEntry => ({
  key: options.key,
  onPress: options.onPress,
  ...(options.on ? options.onEntry : options.offEntry),
});

const stateEntries = (actions: ConversationActions, compact: (() => void) | undefined) => [
  ...(actions.canToggleRead
    ? [
        toggleEntry({
          key: "read",
          on: actions.isRead,
          onEntry: { label: m.common_actions_mark_as_unread(), icon: "circle-dot" },
          offEntry: { label: m.common_actions_mark_as_read(), icon: "check" },
          onPress: actions.toggleRead,
        }),
      ]
    : []),
  toggleEntry({
    key: "mute",
    on: actions.isMuted,
    onEntry: { label: m.common_actions_unmute_notifications(), icon: "bell" },
    offEntry: { label: m.common_actions_mute_notifications(), icon: "bell-off" },
    onPress: actions.toggleMute,
  }),
  ...(compact
    ? [
        {
          key: "compact",
          label: m.agents_slash_compact_title(),
          icon: "fold-vertical" as const,
          onPress: compact,
        },
      ]
    : []),
];

export const AgentConversationToolbar = ({
  conversation,
  isOwner,
  canRename,
  canCompact,
  activity,
  onShare,
  onOpenPanel,
  onCompact,
  onDeleted,
}: AgentConversationToolbarProps) => {
  const actions = useAgentConversationActions(conversation, { onDeleted, confirmArchive: true });
  const favourites = useFavouriteActions();
  const target = { _tag: "conversation" as const, conversationId: conversation.id };
  const compact = () =>
    void onCompact().catch(() =>
      showToast({
        title: m.agents_compact_failed(),
        detail: m.common_feedback_please_try_again(),
        kind: "error",
      }),
    );
  const primary: MenuEntry[] = [
    ...(favourites.ready
      ? [
          toggleEntry({
            key: "favourite",
            on: favourites.rowFor(target) !== undefined,
            onEntry: { label: m.sidebar_favourites_remove(), icon: "heart-off" },
            offEntry: { label: m.sidebar_favourites_add(), icon: "heart" },
            onPress: () => favourites.toggle(target),
          }),
        ]
      : []),
    { key: "share", label: m.common_actions_share(), icon: "share-2", onPress: onShare },
    { key: "link", label: m.common_actions_copy_link(), icon: "link", onPress: actions.copyLink },
    ...(actions.canMakeCopy
      ? [
          {
            key: "copy",
            label: m.agents_menu_make_a_copy(),
            icon: "copy" as const,
            onPress: actions.makeCopy,
          },
        ]
      : []),
    ...(isOwner && canRename && CAN_PROMPT_RENAME
      ? [
          {
            key: "rename",
            label: m.common_actions_rename(),
            icon: "pencil" as const,
            onPress: actions.rename,
          },
        ]
      : []),
  ];
  const secondary = stateEntries(actions, canCompact ? compact : undefined);

  return (
    <>
      <Stack.Toolbar placement="right">
        {activity.toolbarItems}
        {onOpenPanel ? (
          <Stack.Toolbar.Button
            icon={NATIVE_ICONS["panel-right"]}
            iconRenderingMode="template"
            accessibilityLabel={m.agents_panel_toggle()}
            onPress={onOpenPanel}
          />
        ) : null}
        <Stack.Toolbar.Menu
          icon={NATIVE_ICONS.ellipsis}
          iconRenderingMode="template"
          accessibilityLabel={m.common_a11y_conversation_actions()}
        >
          <Stack.Toolbar.Menu inline>
            {primary.map((entry) => (
              <Stack.Toolbar.MenuAction
                key={entry.key}
                icon={NATIVE_ICONS[entry.icon]}
                iconRenderingMode="template"
                onPress={entry.onPress}
              >
                {entry.label}
              </Stack.Toolbar.MenuAction>
            ))}
          </Stack.Toolbar.Menu>
          <Stack.Toolbar.Menu inline>
            {secondary.map((entry) => (
              <Stack.Toolbar.MenuAction
                key={entry.key}
                icon={NATIVE_ICONS[entry.icon]}
                iconRenderingMode="template"
                onPress={entry.onPress}
              >
                {entry.label}
              </Stack.Toolbar.MenuAction>
            ))}
          </Stack.Toolbar.Menu>
          {isOwner && !actions.isArchived ? (
            <Stack.Toolbar.Menu inline>
              <Stack.Toolbar.MenuAction
                icon={NATIVE_ICONS.archive}
                iconRenderingMode="template"
                onPress={actions.archive}
              >
                {m.common_actions_archive()}
              </Stack.Toolbar.MenuAction>
            </Stack.Toolbar.Menu>
          ) : null}
          {isOwner && actions.isArchived ? (
            <Stack.Toolbar.Menu inline>
              <Stack.Toolbar.MenuAction
                icon={NATIVE_ICONS["archive-restore"]}
                iconRenderingMode="template"
                onPress={actions.unarchive}
              >
                {m.common_actions_unarchive()}
              </Stack.Toolbar.MenuAction>
              <Stack.Toolbar.MenuAction
                icon={NATIVE_ICONS["trash-2"]}
                iconRenderingMode="template"
                destructive
                onPress={actions.remove}
              >
                {m.common_actions_delete()}
              </Stack.Toolbar.MenuAction>
            </Stack.Toolbar.Menu>
          ) : null}
        </Stack.Toolbar.Menu>
      </Stack.Toolbar>
      {activity.sheet}
    </>
  );
};

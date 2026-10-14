import type { Conversation } from "@/components/dms/dmContext";
import type { NotificationMuteControls } from "@/components/notifications/notificationMute";
import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { useZero } from "@reintersect/database/zero/react";
import { getPersonPermalink, NotificationKeys } from "@reintersect/effect/schema";
import { mutators } from "@reintersect/zero";
import * as Clipboard from "expo-clipboard";
import { Stack } from "expo-router";
import { useRef } from "react";
import { personMuteRequest, personMuteState } from "@/components/dms/personMute";
import { notificationMuteToolbarMenu } from "@/components/notifications/notificationMuteToolbarMenu";
import { useFavouriteActions } from "@/hooks/useFavouriteActions";
import { awaitAgentMutation } from "@/lib/agents/mutation";
import { DASHBOARD_URL } from "@/lib/constants";
import { NATIVE_ICONS } from "@/lib/nativeIcons.generated";
import { runMutation } from "@/lib/runMutation";
import { showToast } from "@/lib/toast";

interface DMThreadMenuProps {
  partnerId: string;
  conversation: Conversation | undefined;
}

export const DMThreadMenu = ({ partnerId, conversation }: DMThreadMenuProps) => {
  const zero = useZero();
  const favourites = useFavouriteActions();
  const favourite = { _tag: "person" as const, personId: partnerId };
  const favourited = favourites.ready && favourites.rowFor(favourite) !== undefined;
  const pending = useRef(false);
  const unread = (conversation?.unreadCount ?? 0) > 0 || conversation?.markedUnreadAt != null;
  const { muted, muteDescription } = personMuteState(conversation, Date.now());

  const settle = async (action: () => Promise<void>) => {
    if (pending.current) return;
    pending.current = true;
    try {
      await action();
    } catch {
      showToast({ kind: "error", title: m.mobile_dm_action_failed() });
    } finally {
      pending.current = false;
    }
  };

  const toggleRead = () =>
    void settle(async () => {
      if (unread) {
        await awaitAgentMutation(
          zero.mutate(mutators.message.readMessages({ fromMemberId: partnerId })),
        );
        runMutation(
          zero.mutate(
            mutators.notifications.markReadByReadKey({
              readKey: NotificationKeys.conversation(partnerId),
            }),
          ),
          { silent: true },
        );
        return;
      }
      await awaitAgentMutation(
        zero.mutate(
          mutators.message.markUnread({ conversationId: createId(), fromMemberId: partnerId }),
        ),
      );
    });

  const muteControls: NotificationMuteControls = {
    muted,
    muteDescription,
    setMute: (preset) =>
      void settle(() => awaitAgentMutation(zero.mutate(personMuteRequest(partnerId, preset)))),
  };

  const copyLink = () =>
    void settle(async () => {
      await Clipboard.setStringAsync(
        getPersonPermalink({ origin: DASHBOARD_URL, personId: partnerId }),
      );
      showToast({ kind: "success", title: m.common_status_link_copied() });
    });

  return (
    <Stack.Toolbar placement="right">
      <Stack.Toolbar.Menu
        icon={NATIVE_ICONS.ellipsis}
        iconRenderingMode="template"
        accessibilityLabel={m.common_a11y_conversation_actions()}
      >
        <Stack.Toolbar.MenuAction
          hidden={!favourites.ready}
          icon={favourited ? NATIVE_ICONS["heart-off"] : NATIVE_ICONS.heart}
          iconRenderingMode="template"
          onPress={() => favourites.toggle(favourite)}
        >
          {favourited ? m.sidebar_favourites_remove() : m.sidebar_favourites_add()}
        </Stack.Toolbar.MenuAction>
        <Stack.Toolbar.Menu inline>
          <Stack.Toolbar.MenuAction
            icon={NATIVE_ICONS.link}
            iconRenderingMode="template"
            onPress={copyLink}
          >
            {m.common_actions_copy_link()}
          </Stack.Toolbar.MenuAction>
          <Stack.Toolbar.MenuAction
            icon={unread ? NATIVE_ICONS.check : NATIVE_ICONS["circle-dot"]}
            iconRenderingMode="template"
            onPress={toggleRead}
          >
            {unread ? m.common_actions_mark_as_read() : m.common_actions_mark_as_unread()}
          </Stack.Toolbar.MenuAction>
          {notificationMuteToolbarMenu(muteControls)}
        </Stack.Toolbar.Menu>
      </Stack.Toolbar.Menu>
    </Stack.Toolbar>
  );
};

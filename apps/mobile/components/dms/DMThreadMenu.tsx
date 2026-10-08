import type { Conversation } from "@/components/dms/dmContext";
import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { useZero } from "@reintersect/database/zero/react";
import { getPersonPermalink, NotificationKeys } from "@reintersect/effect/schema";
import { mutators } from "@reintersect/zero";
import * as Clipboard from "expo-clipboard";
import { Stack } from "expo-router";
import { useRef } from "react";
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
  const muted = conversation?.notificationsMutedAt != null;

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

  const toggleMute = () =>
    void settle(() =>
      awaitAgentMutation(
        zero.mutate(
          muted
            ? mutators.message.unmute({ fromMemberId: partnerId })
            : mutators.message.mute({ conversationId: createId(), fromMemberId: partnerId }),
        ),
      ),
    );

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
          <Stack.Toolbar.MenuAction
            icon={muted ? NATIVE_ICONS.bell : NATIVE_ICONS["bell-off"]}
            iconRenderingMode="template"
            onPress={toggleMute}
          >
            {muted
              ? m.common_actions_unmute_notifications()
              : m.common_actions_mute_notifications()}
          </Stack.Toolbar.MenuAction>
        </Stack.Toolbar.Menu>
      </Stack.Toolbar.Menu>
    </Stack.Toolbar>
  );
};

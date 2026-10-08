import type { FavouritePlacement, Favourites } from "@/components/home/homeMenuSections";
import type { HomePersonConversation } from "@/components/home/types";
import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { useZero } from "@reintersect/database/zero/react";
import { getPersonPermalink, NotificationKeys } from "@reintersect/effect/schema";
import { mutators } from "@reintersect/zero";
import * as Clipboard from "expo-clipboard";
import { favouriteSection, menuSection } from "@/components/home/homeMenuSections";
import { DASHBOARD_URL } from "@/lib/constants";
import { runMutation } from "@/lib/runMutation";
import { showToast } from "@/lib/toast";

type ConversationState = Pick<
  HomePersonConversation,
  "unreadCount" | "markedUnreadAt" | "notificationsMutedAt"
>;

export const personConversationState = (conversation: ConversationState | undefined) => ({
  muted: conversation?.notificationsMutedAt != null,
  unread: (conversation?.unreadCount ?? 0) > 0 || conversation?.markedUnreadAt != null,
});

interface PersonRowMenuOptions {
  personId: string;
  conversation: ConversationState | undefined;
  favourites: Favourites;
  placement?: FavouritePlacement;
}

export const usePersonRowMenu = ({
  personId,
  conversation,
  favourites,
  placement,
}: PersonRowMenuOptions) => {
  const z = useZero();
  const { muted, unread } = personConversationState(conversation);

  const toggleRead = () => {
    if (!unread) {
      runMutation(
        z.mutate(
          mutators.message.markUnread({ conversationId: createId(), fromMemberId: personId }),
        ),
      );
      return;
    }
    runMutation(z.mutate(mutators.message.readMessages({ fromMemberId: personId })));
    runMutation(
      z.mutate(
        mutators.notifications.markReadByReadKey({
          readKey: NotificationKeys.conversation(personId),
        }),
      ),
      { silent: true },
    );
  };

  const toggleMute = () =>
    runMutation(
      z.mutate(
        muted
          ? mutators.message.unmute({ fromMemberId: personId })
          : mutators.message.mute({ conversationId: createId(), fromMemberId: personId }),
      ),
    );

  const copyLink = () =>
    void Clipboard.setStringAsync(getPersonPermalink({ origin: DASHBOARD_URL, personId })).then(
      () => showToast({ kind: "success", title: m.common_status_link_copied() }),
      () => showToast({ kind: "error", title: m.common_feedback_couldnt_copy_link() }),
    );

  return [
    ...favouriteSection({ favourites, placement, target: { _tag: "person", personId } }),
    ...menuSection([
      { icon: "link", label: m.common_actions_copy_link(), onPress: copyLink },
      {
        icon: unread ? "check" : "circle-dot",
        label: unread ? m.common_actions_mark_as_read() : m.common_actions_mark_as_unread(),
        onPress: toggleRead,
      },
      {
        icon: muted ? "bell" : "bell-off",
        label: muted
          ? m.common_actions_unmute_notifications()
          : m.common_actions_mute_notifications(),
        onPress: toggleMute,
      },
    ]),
  ];
};

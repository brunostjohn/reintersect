import type { RecapCall } from "@/components/calls/recap/useRecapCall";
import type { CallDetail } from "@/components/calls/types";
import type { NativeIconName } from "@/lib/nativeIcons.generated";
import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { useQuery, useZero } from "@reintersect/database/zero/react";
import { mutators, queries } from "@reintersect/zero";
import { captureException } from "@sentry/react-native";
import { Array, Option, Order } from "effect";
import { Alert, Platform, Share } from "react-native";
import { deleteCallRecap, sendCallRecapToGuests } from "@/components/calls/callApi";
import { copyCallLink, publicRecapUrl, webRecapUrl } from "@/components/calls/callLinks";
import { confirmDestructive } from "@/lib/confirm";
import { showToast } from "@/lib/toast";

export interface RecapMenuItem {
  key: string;
  label: string;
  icon: NativeIconName;
  destructive?: boolean;
  onPress: () => void;
}

interface RecapGuest {
  inviteId: string;
  name: string;
  sentAt: number | null;
}

const BY_NAME = Order.mapInput(Order.string, ({ name }: RecapGuest) => name.toLowerCase());

const recapGuests = ({ participants, invites }: Pick<CallDetail, "participants" | "invites">) =>
  Array.sort(
    Array.filterMap(
      Array.filter(invites, ({ cancelledAt, email }) => cancelledAt === null && email !== ""),
      (invite) =>
        Option.map(
          Array.findFirst(
            participants,
            ({ kind, inviteId, firstJoinedAt }) =>
              kind === "guest" && inviteId === invite.id && firstJoinedAt !== null,
          ),
          (participant): RecapGuest => ({
            inviteId: invite.id,
            name: participant.guestName?.trim() || invite.email,
            sentAt: invite.recapSentAt,
          }),
        ),
    ),
    BY_NAME,
  );

const shareUrl = (url: string) =>
  Share.share(Platform.OS === "ios" ? { url } : { message: url }).catch(captureException);

export interface RecapMenuOptions {
  recap: RecapCall;
  onRetry: () => void;
  onDeleted: () => void;
}

export const useRecapMenu = ({ recap, onRetry, onDeleted }: RecapMenuOptions) => {
  const z = useZero();
  const [organization] = useQuery(queries.orgs.current());
  const { call, status, summary, teamSlug } = recap;

  if (!call || teamSlug === undefined) return [];

  const { postId } = call;

  if (postId === null) return [];

  const ready = status === "ready" && summary !== null;
  const shareToken = call.recapShareToken ?? null;
  const canCreateShare = organization?.publicLinksEnabled !== false;
  const guests = recapGuests(call);
  const guestSendShown =
    ready &&
    guests.length > 0 &&
    (organization?.callRecapEmailsToGuests === false ||
      guests.some(({ sentAt }) => sentAt !== null));

  const createShare = async () => {
    const token = createId();
    const result = await z
      .mutate(mutators.calls.shareRecap({ callId: call.id, token }))
      .server.catch((error: unknown) => {
        captureException(error);
        return { type: "error" as const };
      });

    if (result.type === "error") {
      showToast({ kind: "error", title: m.calls_recap_share_create_failed() });
      return;
    }
    await shareUrl(publicRecapUrl(token));
  };

  const stopSharing = async () => {
    const result = await z
      .mutate(mutators.calls.unshareRecap({ callId: call.id }))
      .server.catch((error: unknown) => {
        captureException(error);
        return { type: "error" as const };
      });

    if (result.type === "error")
      showToast({ kind: "error", title: m.calls_recap_share_stop_failed() });
  };

  const sendToGuests = () =>
    Alert.alert(
      m.calls_recap_send_title(),
      [m.calls_recap_send_hint(), guests.map(({ name }) => name).join(", ")].join("\n\n"),
      [
        { style: "cancel", text: m.common_actions_cancel() },
        {
          text: m.calls_recap_send_submit(),
          onPress: () =>
            void sendCallRecapToGuests(
              call.id,
              guests.map(({ inviteId }) => inviteId),
            ),
        },
      ],
    );

  const confirmDelete = () =>
    confirmDestructive({
      title: m.calls_recap_delete_title(),
      message: m.calls_recap_delete_description(),
      confirmLabel: m.common_actions_delete(),
      onConfirm: () =>
        void deleteCallRecap(call.id).then((deleted) => {
          if (deleted) onDeleted();
        }),
    });

  const items: (RecapMenuItem | false)[] = [
    ready &&
      shareToken === null &&
      canCreateShare && {
        key: "share",
        label: m.calls_recap_share_title(),
        icon: "share",
        onPress: () => void createShare(),
      },
    ready &&
      shareToken !== null && {
        key: "shareLink",
        label: m.calls_recap_share_link_label(),
        icon: "globe",
        onPress: () => void shareUrl(publicRecapUrl(shareToken)),
      },
    ready &&
      shareToken !== null && {
        key: "stopSharing",
        label: m.calls_recap_share_stop(),
        icon: "link-2-off",
        onPress: () => void stopSharing(),
      },
    guestSendShown && {
      key: "sendGuests",
      label: m.calls_recap_send_action(),
      icon: "mail",
      onPress: sendToGuests,
    },
    {
      key: "copyLink",
      label: m.common_actions_copy_link(),
      icon: "link",
      onPress: () => void copyCallLink(webRecapUrl({ callId: call.id, postId, teamSlug })),
    },
    status === "failed" && {
      key: "retry",
      label: m.common_actions_try_again(),
      icon: "refresh-cw",
      onPress: onRetry,
    },
    recap.canDelete && {
      key: "delete",
      label: m.mobile_calls_recap_menu_delete(),
      icon: "trash-2",
      destructive: true,
      onPress: confirmDelete,
    },
  ];

  return items.filter((item): item is RecapMenuItem => item !== false);
};

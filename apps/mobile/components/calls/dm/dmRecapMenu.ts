import type { RecapCall } from "@/components/calls/recap/useRecapCall";
import type { RecapMenuItem } from "@/components/calls/recap/useRecapMenu";
import { m } from "@reintersect/copy/messages";
import { deleteCallRecap } from "@/components/calls/callApi";
import { copyCallLink } from "@/components/calls/callLinks";
import { confirmDestructive } from "@/lib/confirm";
import { DASHBOARD_URL } from "@/lib/constants";

export interface DmRecapMenuOptions {
  recap: RecapCall;
  partnerMemberId: string;
  onRetry: () => void;
  onDeleted: () => void;
}

export const dmRecapWebUrl = (partnerMemberId: string, callId: string) =>
  new URL(`/people/${partnerMemberId}/call/${callId}/summary`, DASHBOARD_URL).toString();

export const dmRecapMenu = ({ recap, partnerMemberId, onRetry, onDeleted }: DmRecapMenuOptions) => {
  const { call, status } = recap;

  if (!call) return [];

  const confirmDelete = () =>
    confirmDestructive({
      title: m.calls_recap_delete_title(),
      message: m.calls_recap_delete_description({ noun: "call" }),
      confirmLabel: m.common_actions_delete(),
      onConfirm: () =>
        void deleteCallRecap(call.id).then((deleted) => {
          if (deleted) onDeleted();
        }),
    });

  const items: (RecapMenuItem | false)[] = [
    {
      key: "copyLink",
      label: m.common_actions_copy_link(),
      icon: "link",
      onPress: () => void copyCallLink(dmRecapWebUrl(partnerMemberId, call.id)),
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

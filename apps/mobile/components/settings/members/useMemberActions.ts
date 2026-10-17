import type { AssignableRole, WorkspaceMemberRowData } from "./types";
import { m } from "@reintersect/copy/messages";
import { useZero } from "@reintersect/database/zero/react";
import { mutators } from "@reintersect/zero";
import { captureException } from "@sentry/react-native";
import * as Clipboard from "expo-clipboard";
import { confirmDestructive } from "@/lib/confirm";
import { observeMutation } from "@/lib/optimisticMutation";
import { showToast } from "@/lib/toast";
import { memberName } from "./memberLabels";

export const copyMemberEmail = (email: string) =>
  Clipboard.setStringAsync(email).then(
    () => true,
    (error: unknown) => {
      captureException(error);
      showToast({ kind: "error", title: m.settings_workspace_member_row_copy_email_failed() });

      return false;
    },
  );

export const useMemberActions = () => {
  const z = useZero();

  const setRole = (memberId: string, role: AssignableRole) => {
    const { confirmed } = observeMutation(() =>
      z.mutate(mutators.org.setMemberRole({ memberId, role })),
    );

    return confirmed.then((ok) => {
      if (!ok) showToast({ kind: "error", title: m.common_feedback_update_role_failed() });

      return ok;
    });
  };

  const remove = (memberId: string) =>
    void observeMutation(() => z.mutate(mutators.org.removeMember({ memberId }))).confirmed.then(
      (ok) => {
        if (!ok) showToast({ kind: "error", title: m.common_feedback_remove_member_failed() });
      },
    );

  const confirmRemoval = (member: WorkspaceMemberRowData, onConfirmed?: () => void) =>
    confirmDestructive({
      title: m.settings_workspace_members_remove_title({ name: memberName(member) }),
      message: m.settings_workspace_members_remove_description(),
      confirmLabel: m.common_actions_remove_member(),
      onConfirm: () => {
        onConfirmed?.();
        remove(member.id);
      },
    });

  return { setRole, confirmRemoval };
};

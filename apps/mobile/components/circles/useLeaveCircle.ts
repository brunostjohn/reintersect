import { m } from "@reintersect/copy/messages";
import { useZero } from "@reintersect/database/zero/react";
import { mutators } from "@reintersect/zero";
import { confirmDestructive } from "@/lib/confirm";
import { runMutation } from "@/lib/runMutation";

export const useLeaveCircle = (onLeft?: () => void) => {
  const z = useZero();

  return (teamId: string) =>
    confirmDestructive({
      confirmLabel: m.circles_actions_leave_circle(),
      message: m.mobile_settings_index_you_ll_lose_access_until(),
      onConfirm: () => {
        runMutation(z.mutate(mutators.teamMember.leave({ teamId })));
        onLeft?.();
      },
      title: m.circles_leave_title(),
    });
};

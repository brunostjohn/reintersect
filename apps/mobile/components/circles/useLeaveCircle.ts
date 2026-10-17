import type { CircleJoinPolicy } from "@reintersect/effect/schema";
import { m } from "@reintersect/copy/messages";
import { useZero } from "@reintersect/database/zero/react";
import { isEveryoneCircle } from "@reintersect/effect/schema";
import { mutators } from "@reintersect/zero";
import { confirmDestructive } from "@/lib/confirm";
import { runMutation } from "@/lib/runMutation";

export type CircleLeaveKind = "confirm" | "direct" | "none";

interface CircleLeaveOptions {
  readonly visibility: string;
  readonly joinPolicy: CircleJoinPolicy;
  readonly joined: boolean;
}

export const circleLeaveKind = ({ visibility, joinPolicy, joined }: CircleLeaveOptions) => {
  if (visibility !== "public") return "confirm";
  if (joined && !isEveryoneCircle({ joinPolicy })) return "direct";

  return "none";
};

interface LeaveRequest {
  readonly teamId: string;
  readonly kind: CircleLeaveKind;
  readonly owner: boolean;
}

export const useLeaveCircle = (onLeft?: () => void) => {
  const z = useZero();
  const leave = (teamId: string) => runMutation(z.mutate(mutators.teamMember.leave({ teamId })));

  return ({ teamId, kind, owner }: LeaveRequest) => {
    if (kind === "none") return;
    if (kind === "direct") {
      leave(teamId);
      return;
    }
    confirmDestructive({
      confirmLabel: m.circles_actions_leave_circle(),
      message: owner
        ? m.circles_leave_owner_description()
        : m.mobile_settings_index_you_ll_lose_access_until(),
      onConfirm: () => {
        leave(teamId);
        onLeft?.();
      },
      title: m.circles_leave_title(),
    });
  };
};

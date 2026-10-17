import type { LeaveCandidate } from "./circlesLeave";
import { m } from "@reintersect/copy/messages";
import { useZero } from "@reintersect/database/zero/react";
import { mutators } from "@reintersect/zero";
import { Array } from "effect";
import { Alert } from "react-native";
import { confirmDestructive } from "@/lib/confirm";
import { circlesLeavePlan } from "./circlesLeave";
import { runReportedMutation } from "./reportedMutation";

export const useConfirmLeaveCircles = () => {
  const z = useZero();

  return (candidates: ReadonlyArray<LeaveCandidate>, onLeft?: (count: number) => void) => {
    const { leavable, notes, title } = circlesLeavePlan(candidates);
    const message = notes.length === 0 ? undefined : notes.join("\n");

    if (leavable.length === 0) {
      Alert.alert(title, message);
      return;
    }

    confirmDestructive({
      title,
      message,
      confirmLabel: m.circles_all_bulk_leave(),
      onConfirm: () => {
        Array.forEach(leavable, ({ team }) =>
          runReportedMutation(
            () => z.mutate(mutators.teamMember.leave({ teamId: team.id })),
            m.circles_leave_failed(),
          ),
        );
        onLeft?.(leavable.length);
      },
    });
  };
};

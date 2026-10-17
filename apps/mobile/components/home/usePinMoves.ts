import type { PinNeighbours } from "./pinReorder";
import { m } from "@reintersect/copy/messages";
import { useZero } from "@reintersect/database/zero/react";
import { mutators } from "@reintersect/zero";
import { runReportedMutation } from "@/components/circlesAll/reportedMutation";

export interface PinMove extends PinNeighbours {
  readonly id: string;
  readonly method: "drag" | "menu";
}

export const usePinMoves = () => {
  const z = useZero();

  const moveCircle = ({ id, beforeId, afterId, method }: PinMove) =>
    runReportedMutation(
      () =>
        z.mutate(
          mutators.circleMembership.movePin({
            teamId: id,
            position: "",
            beforeTeamId: beforeId,
            afterTeamId: afterId,
            method,
          }),
        ),
      m.circles_pin_move_failed(),
    );

  const movePerson = ({ id, beforeId, afterId, method }: PinMove) =>
    runReportedMutation(
      () =>
        z.mutate(
          mutators.personPin.move({
            personId: id,
            position: "",
            beforePersonId: beforeId,
            afterPersonId: afterId,
            method,
          }),
        ),
      m.people_pin_move_failed(),
    );

  return { moveCircle, movePerson };
};

export type PinMoves = ReturnType<typeof usePinMoves>;

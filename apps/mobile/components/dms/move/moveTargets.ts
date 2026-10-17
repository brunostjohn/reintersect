import type { DmSharedCircleRow } from "@reintersect/zero";
import { isChatCapableCircle } from "@reintersect/database/circleChat";

export const isMoveTarget = (circle: Pick<DmSharedCircleRow, "kind" | "connectPeer">) =>
  circle.kind === "chat" && isChatCapableCircle(circle);

export type MoveCirclesStatus = "ready" | "error" | "empty" | "loading";

export interface MoveCirclesState {
  readonly targets: number;
  readonly failed: boolean;
  readonly complete: boolean;
}

export const moveCirclesStatus = ({
  targets,
  failed,
  complete,
}: MoveCirclesState): MoveCirclesStatus => {
  if (targets > 0) return "ready";
  if (failed) return "error";

  return complete ? "empty" : "loading";
};

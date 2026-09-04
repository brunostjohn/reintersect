import type { ChatStatus } from "ai";

export type TurnPhase = "working" | "awaiting-user" | "settled";

interface TurnPhaseOptions {
  status: ChatStatus;
  ongoingStreamId: string | null;
  isPendingGeneration: boolean;
  hasExhaustedReconnects: boolean;
  isStopping: boolean;
  isAwaitingUser: boolean;
  isCompacting: boolean;
}

export const getTurnPhase = ({
  status,
  ongoingStreamId,
  isPendingGeneration,
  hasExhaustedReconnects,
  isStopping,
  isAwaitingUser,
  isCompacting,
}: TurnPhaseOptions): TurnPhase => {
  if (status === "submitted" || status === "streaming" || isStopping) return "working";
  if (isAwaitingUser) return "awaiting-user";
  if (isPendingGeneration || isCompacting) return "working";
  if (ongoingStreamId !== null && !hasExhaustedReconnects) return "working";

  return "settled";
};

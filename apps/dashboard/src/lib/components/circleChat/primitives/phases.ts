import type { ConversationPhase, LoopStripKind } from "$lib/components/circleChat/types";

export const LOOP_STRIP_PHASES: Record<LoopStripKind, ConversationPhase> = {
  waitingOnYou: "waiting",
  agreed: "agreed",
  new: "discussing",
  done: "done",
};

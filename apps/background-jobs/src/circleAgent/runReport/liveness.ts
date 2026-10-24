import type { ConversationTurnStateRow } from "@reintersect/database/turnState";
import { conversationTurnState } from "@reintersect/database/turnState";
import { isGenerationActive } from "@reintersect/zero/mutations";

export const isRunLive = (row: ConversationTurnStateRow, nowMs: number) => {
  const state = conversationTurnState(row);

  return isGenerationActive(
    {
      ongoingStreamId: state.ongoingStreamId,
      generationRequestedAt: state.generationRequestedAt?.getTime() ?? null,
    },
    nowMs,
  );
};

export const runHasError = (row: ConversationTurnStateRow) => conversationTurnState(row).hasError;

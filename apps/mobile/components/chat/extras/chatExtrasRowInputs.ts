import type { ChatRow } from "@/components/chat/model/types";
import type { ChatExtrasRowData } from "./useChatExtrasState";
import { NO_ROW_INPUTS } from "@/components/chat/rows/rowInputs";

export const chatExtrasRowInputs = (
  { promises, followUps, now }: ChatExtrasRowData,
  row: ChatRow,
): ReadonlyArray<unknown> => {
  if (row.kind !== "message") return NO_ROW_INPUTS;

  const rowPromises = promises.get(row.messageId);
  const followUp = followUps.get(row.messageId);

  return rowPromises === undefined && followUp === undefined
    ? NO_ROW_INPUTS
    : [rowPromises, followUp, now];
};

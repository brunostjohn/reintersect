import type { ChatRow } from "@/components/chat/model/types";
import type { ChatRowLookups } from "./types";

export const NO_ROW_INPUTS: ReadonlyArray<unknown> = [];

export const chatRowLookupInputs = (
  row: ChatRow,
  lookups: ChatRowLookups | undefined,
): ReadonlyArray<unknown> => {
  if (lookups === undefined) return NO_ROW_INPUTS;
  if (row.kind === "message") return [lookups.hasPublicLink?.(row.messageId) === true];
  if (row.kind !== "system") return NO_ROW_INPUTS;

  const { event } = row;

  if (event.kind === "call") {
    return [lookups.startingCall === true, lookups.plannedCall?.(event.callId)];
  }
  if (event.kind === "moveRequest" || event.kind === "moveLink") {
    const found = lookups.moveRequest?.(event.moveRequestId);

    return [
      found?.request,
      found?.missing,
      lookups.canAnswerMove === true,
      lookups.resolvingMove?.(event.moveRequestId) === true,
    ];
  }

  return NO_ROW_INPUTS;
};

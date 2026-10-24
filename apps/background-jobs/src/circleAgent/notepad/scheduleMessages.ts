import { MAX_CIRCLE_WRITES } from "#circleAgent/writeLedger";

export const ROUTINE_LIMIT_MESSAGE = `You may set up or stop routines up to ${MAX_CIRCLE_WRITES.routine} times per turn, and this turn already has, so nothing changed.`;

export const ROUTINE_FAILED_MESSAGE =
  "The routine could not be changed because of an internal error. Say plainly that nothing changed.";

export const ROUTINE_NOT_HERE_MESSAGE =
  "That routine isn't set up in this circle, so nothing changed. Use a routine id from your notepad.";

export const WATCH_LIMIT_MESSAGE = `You may set up or stop watches up to ${MAX_CIRCLE_WRITES.watch} times per turn, and this turn already has, so nothing changed.`;

export const WATCH_FAILED_MESSAGE =
  "The watch could not be changed because of an internal error. Say plainly that nothing changed.";

export const WATCH_NOT_HERE_MESSAGE =
  "That watch isn't set up in this circle, so nothing changed. Use a watch id from your notepad.";

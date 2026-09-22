import type { AgentCompactionAbandonReason } from "@reintersect/effect/services";
import { Cause, Option } from "effect";

export const abandonReasonOf = (cause: Cause.Cause<unknown>): AgentCompactionAbandonReason => {
  if (Cause.isInterruptedOnly(cause)) return "interrupted";

  const timedOut = Option.exists(Cause.failureOption(cause), Cause.isTimeoutException);

  return timedOut ? "timed_out" : "summarizer_failed";
};

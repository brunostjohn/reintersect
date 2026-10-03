import type { AgentCompactionAbandonReason } from "@reintersect/effect/services";
import { Cause } from "effect";

export const abandonReasonOf = (cause: Cause.Cause<unknown>): AgentCompactionAbandonReason =>
  Cause.isInterruptedOnly(cause) ? "interrupted" : "summarizer_failed";

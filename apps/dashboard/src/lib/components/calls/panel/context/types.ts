import type {
  CallContext,
  CallContextCommitment,
  CallContextLastCall,
  CallDecisionCitation,
  SearchAnswerDecisionCitation,
  SearchSettled,
} from "@reintersect/backend/schema";
import type { FrontendAnalyticsEventProperties } from "$lib/analytics/types";
import type { MemorySourceGlyphKind } from "$lib/memory/callSource";

export type {
  CallContext,
  CallContextCommitment,
  CallContextLastCall,
  CallDecisionCitation,
  SearchAnswerDecisionCitation,
};

export type CallContextOwner = SearchSettled["owners"][number];

export type CallContextNextStep = CallContextLastCall["nextSteps"][number];

export type CallContextClickKind = FrontendAnalyticsEventProperties["call_context_clicked"]["kind"];

export type CallContextSource = (callId: string) => Promise<CallContext>;

export interface ContextQuoteSource {
  readonly kind: Extract<MemorySourceGlyphKind, "call" | "conversation" | "decision" | "other">;
  readonly label: string;
}

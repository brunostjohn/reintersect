import type { CallDebriefSide } from "@reintersect/calls";
import type { CallSummaryTarget } from "@reintersect/effect/schema/externalReferences";
import type { FrontendAnalyticsEventProperties } from "$lib/analytics/types";
import type { CallPromiseKeepOutcome } from "$lib/components/calls/types";

export type DebriefOpenKind =
  FrontendAnalyticsEventProperties["call_debrief_source_opened"]["kind"];

export type DebriefSourceKind = Exclude<DebriefOpenKind, "transcript"> | "memory";

export interface DebriefSource {
  readonly key: string;
  readonly kind: DebriefSourceKind;
  readonly label: string;
  readonly description: string;
  readonly title: string | null;
  readonly href: string | null;
}

export interface DebriefCites {
  readonly seqs: readonly number[];
  readonly sources: readonly DebriefSource[];
}

export interface DebriefLine {
  readonly key: string;
  readonly target: CallSummaryTarget;
  readonly text: string;
  readonly cites: DebriefCites;
}

export type DebriefKeepPhase = "idle" | "sending" | "done" | "failed";

export type DebriefKeepState = DebriefKeepPhase | "gone";

export interface DebriefCarriedRow {
  readonly memoryId: string;
  readonly side: CallDebriefSide;
  readonly text: string;
  readonly owner: string | null;
  readonly probable: boolean;
  readonly due: string | null;
  readonly overdue: boolean;
  readonly from: DebriefSource;
  readonly phase: DebriefKeepPhase;
}

export interface DebriefView {
  readonly lede: DebriefLine | null;
  readonly annotations: ReadonlyMap<string, readonly DebriefLine[]>;
  readonly carried: readonly DebriefCarriedRow[];
}

export interface DebriefTeamInput {
  readonly slug: string;
}

export interface DebriefPostInput {
  readonly id: string;
  readonly title?: unknown;
  readonly aiGeneratedTitle: string | null;
  readonly team?: DebriefTeamInput | undefined;
}

export interface DebriefCallInput {
  readonly id: string;
  readonly postId: string | null;
  readonly title: string | null;
  readonly startedAt: number | null;
  readonly post?: DebriefPostInput | undefined;
}

export interface DebriefReplyInput {
  readonly id: string;
  readonly repliesToId: string | null;
}

export interface DebriefConnectorInput {
  readonly title: string;
  readonly url: string;
  readonly syncedAt: number | null;
}

export interface DebriefProvenanceInput {
  readonly observedAt: number;
  readonly decisionId: string | null;
  readonly externalUrl: string | null;
  readonly callSegmentSeq: number | null;
  readonly callSegmentStartMs: number | null;
  readonly post?: DebriefPostInput | undefined;
  readonly reply?: DebriefReplyInput | undefined;
  readonly call?: DebriefCallInput | undefined;
  readonly connectorResource?: DebriefConnectorInput | undefined;
}

export interface DebriefMemoryInput {
  readonly id: string;
  readonly keptAt: number | null;
  readonly createdAt: number;
  readonly provenance?: DebriefProvenanceInput | undefined;
}

export interface DebriefRowInput {
  readonly debrief: unknown;
  readonly updatedAt: number;
}

export interface RecapDebriefInputs {
  readonly callId: string;
  readonly teamId: string | null;
  readonly summaryAt: number | null;
  readonly transcriptVersion: number;
  readonly markKept?: (memoryId: string) => Promise<CallPromiseKeepOutcome>;
}

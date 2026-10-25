import type { CallSummary, SummaryProbableContext } from "@reintersect/calls";
import type { CallProcessingStatus, CallStatus } from "@reintersect/database/generatedClient";
import type { HashMap, Option } from "effect";

export interface AgentCallPerson {
  readonly name: string;
  readonly guest: boolean;
}

export interface AgentCallSummary extends CallSummary {
  readonly people: HashMap.HashMap<string, AgentCallPerson>;
  readonly voices: SummaryProbableContext;
}

export interface AgentCall {
  readonly id: string;
  readonly postId: Option.Option<string>;
  readonly title: string;
  readonly url: string;
  readonly status: CallStatus;
  readonly processingStatus: CallProcessingStatus;
  readonly organizer: string;
  readonly scheduledFor: Option.Option<Date>;
  readonly plannedMinutes: Option.Option<number>;
  readonly startedAt: Option.Option<Date>;
  readonly durationSeconds: Option.Option<number>;
  readonly attended: ReadonlyArray<AgentCallPerson>;
  readonly invited: ReadonlyArray<AgentCallPerson>;
  readonly guestInvites: number;
  readonly summary: Option.Option<AgentCallSummary>;
  readonly liveHeadline: Option.Option<string>;
  readonly degraded: boolean;
  readonly degradedGapMinutes: Option.Option<number>;
  readonly chatCount: number;
}

export interface AgentCallTranscriptStats {
  readonly segments: number;
  readonly firstSeq: Option.Option<number>;
  readonly lastSeq: Option.Option<number>;
}

export interface AgentCallLine {
  readonly name: string;
  readonly offsetMs: number;
  readonly seq: Option.Option<number>;
  readonly text: string;
}

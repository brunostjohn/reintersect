import type {
  CallSummaryAgreement,
  CallSummaryClaim,
  CallSummaryConcern,
  CallSummaryFigure,
  CallSummaryIdea,
  CallSummaryItem,
  CallSummaryLesson,
  CallSummaryNextStep,
  CallSummaryQuestion,
  CallSummaryQuote,
  CallSummaryTopic,
  CallSummaryUpdate,
} from "#schema/summary";

export interface CallSummaryParticipant {
  readonly handle: string;
  readonly name: string;
  readonly kind: "member" | "guest";
  readonly startedTheCall: boolean;
  readonly emailDomain: string | null;
}

export interface CallSummaryChatMessage {
  readonly name: string;
  readonly atMs: number;
  readonly text: string;
}

export interface CallSummarySegment {
  readonly seq: number;
  readonly participantId: string;
  readonly startMs: number;
  readonly text: string;
}

export type CallSummaryLiveItemKind = "note" | "action" | "ask" | "agreement";

export interface CallSummaryLiveItem {
  readonly kind: CallSummaryLiveItemKind;
  readonly seq: number;
  readonly ownerHandle: string | null;
  readonly ownerSetOnCall: boolean;
  readonly addresseeName: string | null;
  readonly text: string;
}

export interface CallSummaryInput {
  readonly workspaceName: string;
  readonly callTitle: string | null;
  readonly callDate: string | null;
  readonly workspaceEmailDomain: string | null;
  readonly chat: readonly CallSummaryChatMessage[];
  readonly participants: readonly CallSummaryParticipant[];
  readonly segments: readonly CallSummarySegment[];
  readonly liveItems: readonly CallSummaryLiveItem[];
  readonly struckLiveItems: readonly CallSummaryLiveItem[];
  readonly participantNames: ReadonlyMap<string, string>;
  readonly durationSeconds: number;
}

export interface PreparedCallSummaryInput {
  readonly prompt: string;
  readonly chunks: readonly string[];
  readonly tokenEstimate: number;
  readonly handles: readonly string[];
  readonly segmentSeqs: readonly number[];
  readonly external: boolean;
}

export type CallSummaryIssue =
  | { readonly kind: "unresolved_cite"; readonly path: string; readonly cite: string }
  | { readonly kind: "unknown_handle"; readonly path: string; readonly handle: string }
  | { readonly kind: "invalid_due"; readonly path: string; readonly due: string }
  | { readonly kind: "stray_cite_token"; readonly path: string }
  | { readonly kind: "duplicate_item"; readonly path: string }
  | { readonly kind: "overview_without_cites" };

export type CallSummarySpineTarget =
  | { readonly _tag: "item"; readonly topic: number; readonly item: number }
  | { readonly _tag: "nextStep"; readonly index: number };

export interface CallSummaryItemRef<Item extends CallSummaryItem = CallSummaryItem> {
  readonly topic: CallSummaryTopic;
  readonly item: Item;
  readonly target: Extract<CallSummarySpineTarget, { readonly _tag: "item" }>;
}

export interface CallSummaryNextStepRef {
  readonly nextStep: CallSummaryNextStep;
  readonly target: Extract<CallSummarySpineTarget, { readonly _tag: "nextStep" }>;
}

interface CallSummarySpineItems {
  readonly agreed: CallSummaryAgreement;
  readonly openQuestions: CallSummaryQuestion;
  readonly ideas: CallSummaryIdea;
  readonly lessons: CallSummaryLesson;
  readonly blocked: CallSummaryUpdate;
  readonly quotes: CallSummaryQuote;
  readonly concerns: CallSummaryConcern;
  readonly offer: CallSummaryFigure;
  readonly claims: CallSummaryClaim;
}

export type CallSummarySpineSection =
  | { readonly kind: "nextSteps"; readonly entries: readonly CallSummaryNextStepRef[] }
  | {
      readonly [Kind in keyof CallSummarySpineItems]: {
        readonly kind: Kind;
        readonly entries: readonly CallSummaryItemRef<CallSummarySpineItems[Kind]>[];
      };
    }[keyof CallSummarySpineItems];

export type CallSummarySpineSectionKind = CallSummarySpineSection["kind"];

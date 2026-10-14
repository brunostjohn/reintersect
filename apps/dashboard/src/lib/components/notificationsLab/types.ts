import type { ConversationPhase } from "$lib/components/circleChat/types";

export type { ConversationPhase };

export type LabTier = "needsYou" | "worthKnowing" | "ambient";

export type LabStatus = "ready" | "loading" | "empty" | "error";

export type LabStackState = "new" | "seen" | "snoozed" | "muted" | "done";

export type LabAgentKind = "reintersect" | "claudeCode" | "codex";

export type LabRunState = "running" | "needsApproval" | "question" | "finished" | "failed";

export type LabTaskKind = "subagent" | "background" | "monitor";

export interface LabPerson {
  readonly id: string;
  readonly name: string;
  readonly kind: "person" | "agent";
  readonly agent?: LabAgentKind;
}

export interface LabCircle {
  readonly id: string;
  readonly name: string;
  readonly emoji: string;
}

export interface LabApp {
  readonly id: string;
  readonly name: string;
  readonly stream: string;
}

export type LabSubject =
  | {
      readonly kind: "conversation";
      readonly phase: ConversationPhase;
      readonly waitingOnYou: boolean;
    }
  | {
      readonly kind: "agentChat";
      readonly agent: LabAgentKind;
      readonly run: LabRunState;
      readonly shared: boolean;
    }
  | { readonly kind: "dm" }
  | { readonly kind: "call"; readonly live: boolean }
  | { readonly kind: "decision" }
  | { readonly kind: "app"; readonly app: LabApp }
  | { readonly kind: "integration"; readonly provider: string }
  | { readonly kind: "promise"; readonly mine: boolean; readonly overdue: boolean };

export type LabSubjectKind = LabSubject["kind"];

export type LabReason =
  | { readonly kind: "waitingOnYou"; readonly person: LabPerson }
  | { readonly kind: "mentioned"; readonly person: LabPerson }
  | { readonly kind: "repliedToYou"; readonly person: LabPerson }
  | { readonly kind: "agreed" }
  | { readonly kind: "decided"; readonly person: LabPerson }
  | { readonly kind: "decisionReview"; readonly trigger: string }
  | { readonly kind: "inConversation" }
  | { readonly kind: "followingCircle" }
  | { readonly kind: "agentNeedsInput"; readonly person: LabPerson }
  | { readonly kind: "agentFinished"; readonly person: LabPerson }
  | { readonly kind: "agentApproval"; readonly agent: string }
  | { readonly kind: "agentQuestion"; readonly agent: string }
  | { readonly kind: "agentChanges"; readonly agent: string }
  | { readonly kind: "agentDone"; readonly agent: string }
  | { readonly kind: "agentFailed"; readonly agent: string }
  | { readonly kind: "agentStarted"; readonly agent: string }
  | { readonly kind: "agentShared"; readonly person: LabPerson }
  | { readonly kind: "callSoon"; readonly startsIn: string }
  | { readonly kind: "callLive"; readonly count: number }
  | { readonly kind: "callSummary" }
  | { readonly kind: "callRecapToSend" }
  | { readonly kind: "direct"; readonly person: LabPerson }
  | { readonly kind: "appActivity"; readonly count: number }
  | { readonly kind: "appAssigned"; readonly count: number }
  | { readonly kind: "integrationLost"; readonly provider: string }
  | { readonly kind: "promiseDue"; readonly due: string }
  | { readonly kind: "promiseOverdue"; readonly due: string }
  | { readonly kind: "promiseTheirs"; readonly person: LabPerson; readonly due: string };

export type LabReasonKind = LabReason["kind"];

export type LabPrimaryAction =
  | "reply"
  | "answer"
  | "makeDecision"
  | "readDecision"
  | "join"
  | "review"
  | "openSummary"
  | "approve"
  | "retry"
  | "readRecap"
  | "sendRecap"
  | "reconnect"
  | "markDone"
  | "nudge"
  | "openChat"
  | "openApp";

export type LabEvent =
  | {
      readonly kind: "message";
      readonly id: string;
      readonly person: LabPerson;
      readonly text: string;
      readonly at: string;
      readonly toYou?: boolean;
    }
  | {
      readonly kind: "status";
      readonly id: string;
      readonly phase: ConversationPhase;
      readonly waitingOnYou?: boolean;
      readonly at: string;
    }
  | {
      readonly kind: "decision";
      readonly id: string;
      readonly title: string;
      readonly statement: string;
      readonly at: string;
    }
  | {
      readonly kind: "run";
      readonly id: string;
      readonly person: LabPerson;
      readonly text: string;
      readonly at: string;
    }
  | {
      readonly kind: "call";
      readonly id: string;
      readonly title: string;
      readonly text: string;
      readonly at: string;
    }
  | {
      readonly kind: "approval";
      readonly id: string;
      readonly tool: string;
      readonly detail: string;
      readonly at: string;
    }
  | {
      readonly kind: "task";
      readonly id: string;
      readonly task: LabTaskKind;
      readonly text: string;
      readonly failed?: boolean;
      readonly at: string;
    }
  | {
      readonly kind: "changes";
      readonly id: string;
      readonly files: number;
      readonly added: number;
      readonly removed: number;
      readonly pullRequest: string | null;
      readonly at: string;
    }
  | { readonly kind: "failure"; readonly id: string; readonly text: string; readonly at: string }
  | { readonly kind: "item"; readonly id: string; readonly text: string; readonly at: string };

export interface LabStack {
  readonly id: string;
  readonly subject: LabSubject;
  readonly tier: LabTier;
  readonly reason: LabReason;
  readonly circle: LabCircle | null;
  readonly title: string;
  readonly titleByMachine: boolean;
  readonly whereItStands: string | null;
  readonly lead: string | null;
  readonly people: ReadonlyArray<LabPerson>;
  readonly events: ReadonlyArray<LabEvent>;
  readonly newCount: number;
  readonly updatedAt: string;
  readonly primary: LabPrimaryAction | null;
  readonly state: LabStackState;
  readonly snoozedUntil?: string;
}

export interface LabAmbient {
  readonly circle: LabCircle;
  readonly messages: number;
  readonly conversations: number;
}

export interface LabCall {
  readonly id: string;
  readonly title: string;
  readonly circle: LabCircle;
  readonly startsIn: string;
  readonly live: boolean;
  readonly people: ReadonlyArray<LabPerson>;
}

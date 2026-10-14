import type { StatusPhase } from "#contract/index";
import type { ChatScript, Gold, Prng } from "#script/index";

export type FakePass = "explicit" | "place" | "batch" | "recheck";

export interface FakeOpened {
  readonly kind: "opened";
  readonly atMs: number;
  readonly conversation: string;
}

export interface FakeFiled {
  readonly kind: "filed";
  readonly atMs: number;
  readonly messageId: string;
  readonly conversation: string;
  readonly pass: FakePass;
  readonly provisional: boolean;
}

export interface FakeSmalltalk {
  readonly kind: "smalltalk";
  readonly atMs: number;
  readonly messageId: string;
  readonly pass: FakePass;
  readonly provisional: boolean;
}

export interface FakeMoved {
  readonly kind: "moved";
  readonly atMs: number;
  readonly messageId: string;
  readonly from: Gold;
  readonly to: Gold;
}

export interface FakeTitled {
  readonly kind: "titled";
  readonly atMs: number;
  readonly conversation: string;
  readonly title: string;
}

export interface FakeLine {
  readonly kind: "line";
  readonly atMs: number;
  readonly conversation: string;
  readonly line: string;
}

export interface FakeStatus {
  readonly kind: "status";
  readonly atMs: number;
  readonly conversation: string;
  readonly phase: StatusPhase;
  readonly waitingOn: ReadonlyArray<string>;
  readonly why: string;
}

export interface FakeAgreed {
  readonly kind: "agreed";
  readonly atMs: number;
  readonly conversation: string;
  readonly statement: string;
  readonly evidenceMessageIds: ReadonlyArray<string>;
}

export interface FakeRunCard {
  readonly kind: "runCard";
  readonly atMs: number;
  readonly runId: string;
  readonly conversation: string;
  readonly state: "started" | "succeeded" | "failed";
  readonly title: string;
}

export interface FakeCallCard {
  readonly kind: "callCard";
  readonly atMs: number;
  readonly callId: string;
  readonly circleId: string;
  readonly state: "started" | "ended";
}

export interface FakeCallTopic {
  readonly kind: "callTopic";
  readonly atMs: number;
  readonly callId: string;
  readonly conversation: string;
  readonly summary: string;
  readonly agreed: boolean;
}

export type FakeStructuringEvent =
  | FakeOpened
  | FakeFiled
  | FakeSmalltalk
  | FakeMoved
  | FakeTitled
  | FakeLine
  | FakeStatus
  | FakeAgreed
  | FakeRunCard
  | FakeCallCard
  | FakeCallTopic;

export interface DerivedOptions {
  readonly script: ChatScript;
  readonly placed: ReadonlyArray<FakeStructuringEvent>;
  readonly prng: Prng;
}

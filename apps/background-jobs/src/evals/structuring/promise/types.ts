import type {
  AuthorKind,
  ChatMessage,
  People,
  PromiseDue,
  PromiseSource,
} from "@reintersect/chat-structuring/contract";
import type { Option } from "effect";

export const PROMISE_SETS = ["tuning", "heldout"] as const;

export const PROMISE_DOORS = ["cue", "production"] as const;

export type PromiseDoor = (typeof PROMISE_DOORS)[number];

export type PromiseSet = (typeof PROMISE_SETS)[number];

export const PROMISE_KINDS = ["window", "stored"] as const;

export type PromiseKind = (typeof PROMISE_KINDS)[number];

export const PROMISE_CATEGORIES = [
  "plain",
  "relativeTime",
  "thirdParty",
  "offerConditional",
  "intention",
  "pastStatus",
  "question",
  "acceptance",
  "renegotiation",
  "jokeIdiom",
  "agentQuote",
  "callNoise",
  "groupCounterpart",
  "release",
  "storedChange",
  "quietChange",
  "informal",
] as const;

export type PromiseCategory = (typeof PROMISE_CATEGORIES)[number];

export type PromiseChangeKind = "redate" | "reword" | "close" | "done";

export type PromiseClosureRoute = "owner" | "release";

export interface PromisePerson {
  readonly name: string;
  readonly kind: AuthorKind;
}

export interface PromiseLabel {
  readonly to: ReadonlyArray<string>;
  readonly maybeTo?: ReadonlyArray<string>;
  readonly text: string;
  readonly names?: ReadonlyArray<string>;
  readonly due?: string;
  readonly time?: string;
  readonly softDue?: string;
  readonly alsoOn?: ReadonlyArray<number>;
  readonly replaces?: number;
}

export interface PromiseLine {
  readonly by: string;
  readonly text: string;
  readonly replyTo?: number;
  readonly mentions?: ReadonlyArray<string>;
  readonly atMinute?: number;
  readonly promise?: PromiseLabel;
  readonly decoy?: true;
  readonly closedOn?: number;
}

export interface PromiseStoredChange {
  readonly kind: PromiseChangeKind;
  readonly on: number;
  readonly due?: string;
  readonly time?: string;
}

export interface PromiseStoredCase {
  readonly by: string;
  readonly to: ReadonlyArray<string>;
  readonly text: string;
  readonly due?: string;
  readonly time?: string;
  readonly saidDay: string;
  readonly saidTime: string;
  readonly change?: PromiseStoredChange;
}

export interface PromiseCase {
  readonly id: string;
  readonly source: PromiseSource;
  readonly category: PromiseCategory;
  readonly day: string;
  readonly time: string;
  readonly zones?: Readonly<Record<string, string>>;
  readonly present?: ReadonlyArray<string>;
  readonly stored?: ReadonlyArray<PromiseStoredCase>;
  readonly lines: ReadonlyArray<PromiseLine>;
}

export interface PromiseGold {
  readonly messageId: string;
  readonly alternateMessageIds: ReadonlyArray<string>;
  readonly ownerId: string;
  readonly counterpartIds: ReadonlyArray<string>;
  readonly optionalCounterpartIds: ReadonlyArray<string>;
  readonly text: string;
  readonly names: ReadonlyArray<string>;
  readonly due: PromiseDue | null;
  readonly softDueDate: string | null;
  readonly replacesMessageId: string | null;
}

export interface PromiseClosed {
  readonly messageId: string;
  readonly closedMessageId: string;
  readonly ownerId: string;
  readonly route: PromiseClosureRoute;
}

export interface PromiseStoredExpectation {
  readonly route: PromiseClosureRoute | null;
  readonly kind: PromiseChangeKind;
  readonly messageId: string;
  readonly dueDate: string | null;
}

export interface PromiseStored {
  readonly alias: string;
  readonly ownerId: string;
  readonly counterpartIds: ReadonlyArray<string>;
  readonly text: string;
  readonly dueAt: string | null;
  readonly dueDate: string | null;
  readonly saidAt: string;
  readonly expected: PromiseStoredExpectation | null;
}

export interface PromiseExample {
  readonly id: string;
  readonly set: PromiseSet;
  readonly kind: PromiseKind;
  readonly source: PromiseSource;
  readonly category: PromiseCategory;
  readonly at: string;
  readonly people: People;
  readonly timeZones: Readonly<Record<string, string>>;
  readonly messages: ReadonlyArray<ChatMessage>;
  readonly stored: ReadonlyArray<PromiseStored>;
  readonly gold: ReadonlyArray<PromiseGold>;
  readonly closed: ReadonlyArray<PromiseClosed>;
  readonly decoyMessageIds: ReadonlyArray<string>;
  readonly doorFlagged: ReadonlyArray<string>;
}

export interface PromiseCandidate {
  readonly messageId: string;
  readonly ownerId: string;
  readonly counterpartIds: ReadonlyArray<string>;
  readonly text: string;
  readonly dueDate: string | null;
  readonly confidence: number;
}

export interface PromiseRevisionOutcome {
  readonly alias: string;
  readonly messageId: string;
  readonly dueDate: string | null;
  readonly confidence: number;
}

export interface PromiseDroppedOutcome extends PromiseCandidate {
  readonly route: PromiseClosureRoute;
}

export interface PromiseClosureOutcome {
  readonly route: PromiseClosureRoute;
  readonly alias: string;
  readonly messageId: string;
  readonly confidence: number;
}

export interface PromiseOutcome {
  readonly candidates: ReadonlyArray<PromiseCandidate>;
  readonly dropped: ReadonlyArray<PromiseDroppedOutcome>;
  readonly revisions: ReadonlyArray<PromiseRevisionOutcome>;
  readonly closures: ReadonlyArray<PromiseClosureOutcome>;
}

export interface PromiseRunOptions {
  readonly set: PromiseSet;
  readonly door: PromiseDoor;
  readonly allowPaid: boolean;
  readonly out: Option.Option<string>;
}

export interface PromiseRescoreOptions {
  readonly artifact: string;
  readonly minConfidence: Option.Option<number>;
}

export interface PromiseReplayOptions {
  readonly inputs: string;
  readonly labels: string;
  readonly promises: string;
  readonly allowPaid: boolean;
  readonly out: Option.Option<string>;
}

export interface PromiseCheckReplayOptions {
  readonly inputs: string;
  readonly labels: string;
  readonly allowPaid: boolean;
  readonly out: Option.Option<string>;
}

export type PromiseCommand =
  | { readonly _tag: "promiseDryRun" }
  | { readonly _tag: "promiseRun"; readonly options: PromiseRunOptions }
  | { readonly _tag: "promiseRescore"; readonly options: PromiseRescoreOptions }
  | { readonly _tag: "promiseReplay"; readonly options: PromiseReplayOptions }
  | { readonly _tag: "promiseCheckReplay"; readonly options: PromiseCheckReplayOptions };

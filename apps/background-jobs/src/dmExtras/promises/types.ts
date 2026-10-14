import type { Option } from "effect";

export interface ExtractedPromise {
  readonly messageId: string;
  readonly ownerId: string;
  readonly counterpartIds: ReadonlyArray<string>;
  readonly text: string;
  readonly dueAt: Option.Option<Date>;
  readonly confidence: number;
  readonly ordinal: number;
}

export interface PromiseRevision {
  readonly alias: string;
  readonly messageId: string;
  readonly authorId: string;
  readonly text: string;
  readonly dueAt: Option.Option<Date>;
  readonly confidence: number;
  readonly ordinal: number;
}

export interface PromiseWithdrawal {
  readonly alias: string;
  readonly messageId: string;
  readonly authorId: string;
  readonly confidence: number;
}

export interface IgnoredPromiseChange {
  readonly kind: "replace" | "withdraw";
  readonly messageId: string;
  readonly promise: string;
  readonly confidence: number;
}

export interface PromiseSettlement {
  readonly promises: ReadonlyArray<ExtractedPromise>;
  readonly revisions: ReadonlyArray<PromiseRevision>;
  readonly withdrawals: ReadonlyArray<PromiseWithdrawal>;
  readonly releases: ReadonlyArray<PromiseWithdrawal>;
  readonly ignored: ReadonlyArray<IgnoredPromiseChange>;
}

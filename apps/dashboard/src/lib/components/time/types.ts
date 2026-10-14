import type { Snippet } from "svelte";

export type WhenTime =
  | { readonly status: "empty" }
  | { readonly status: "unparsed" }
  | { readonly status: "past"; readonly untilMs: number }
  | { readonly status: "tooFar"; readonly untilMs: number }
  | { readonly status: "ready"; readonly untilMs: number };

export interface WhenOptions {
  readonly now: number;
  readonly maxMs: number;
}

export interface WhenPick {
  readonly untilMs: number;
  readonly content: Snippet;
}

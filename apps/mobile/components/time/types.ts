import type { LucideIcon } from "lucide-react-native";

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

export interface WhenTypedChoice {
  readonly source: "typed";
  readonly untilMs: number;
}

export interface WhenPresetChoice<Key extends string = string> {
  readonly source: "preset";
  readonly key: Key;
  readonly untilMs: number | null;
}

export type WhenChoice<Key extends string = string> = WhenTypedChoice | WhenPresetChoice<Key>;

export interface WhenPreset<Key extends string = string> {
  readonly key: Key;
  readonly label: string;
  readonly until: ((now: number) => number | null) | null;
  readonly icon?: LucideIcon;
  readonly checked?: boolean;
  readonly separated?: boolean;
}

export interface WhenFieldState {
  readonly text: string;
  readonly nowMs: number;
  readonly when: WhenTime;
  readonly setText: (text: string) => void;
}

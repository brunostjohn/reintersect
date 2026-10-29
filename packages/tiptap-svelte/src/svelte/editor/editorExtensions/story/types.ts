import type { Option } from "effect";

export type Direction = -1 | 1;

export type GateContext = Option.Option<string>;

export interface DocRange {
  readonly from: number;
  readonly to: number;
}

export interface StoryCollaborator {
  readonly memberId: string;
  readonly name: string;
  readonly avatarUrl: string | null;
}

export interface StoryAwareness {
  readonly states: Map<number, Record<string, unknown>>;
  getStates(): Map<number, Record<string, unknown>>;
  getLocalState(): Record<string, unknown> | null;
  setLocalStateField(field: string, value: unknown): void;
  on(name: string, listener: (...args: ReadonlyArray<never>) => unknown): void;
  off(name: string, listener: (...args: ReadonlyArray<never>) => unknown): void;
}

export interface StoryAwarenessProvider {
  readonly awareness: StoryAwareness;
  on(event: "synced", listener: () => void): unknown;
  off(event: "synced", listener: () => void): unknown;
}

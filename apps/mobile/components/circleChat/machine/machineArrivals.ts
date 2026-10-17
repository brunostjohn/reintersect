import type { ChatRow } from "@/components/chat/model/types";
import { Array, Option } from "effect";
import { staggerDelay } from "@/components/chat/model/chatArrival";

export type ArrivalSnapshot = ReadonlyMap<string, boolean>;

export interface ArrivalLedger {
  readonly observe: (snapshot: ArrivalSnapshot, now: number) => void;
  readonly pending: (key: string, now: number) => number | null;
  readonly claim: (key: string, now: number) => number | null;
}

interface ArrivalLedgerOptions {
  readonly stagger: boolean;
  readonly playMs: number;
}

interface ArrivalStartsOptions {
  readonly keys: ReadonlyArray<string>;
  readonly now: number;
  readonly stagger: boolean;
}

interface LedgerState {
  previous: ArrivalSnapshot | null;
}

const messageSnapshot = (rows: ReadonlyArray<ChatRow>, present: (row: ChatRow) => boolean) =>
  new Map(
    Array.filterMap(rows, (row) =>
      row.kind === "message" && row.proactive === null
        ? Option.some([row.messageId, present(row)] as const)
        : Option.none(),
    ),
  );

export const chipSnapshot = (rows: ReadonlyArray<ChatRow>): ArrivalSnapshot =>
  messageSnapshot(rows, (row) => row.conversation !== null);

export const hintSnapshot = (rows: ReadonlyArray<ChatRow>): ArrivalSnapshot =>
  messageSnapshot(rows, (row) => row.kind === "message" && row.hint !== null);

export const arrivedKeys = (previous: ArrivalSnapshot, next: ArrivalSnapshot) =>
  Array.filterMap(Array.fromIterable(next), ([key, present]) =>
    present && previous.get(key) === false ? Option.some(key) : Option.none(),
  );

export const arrivalStarts = ({ keys, now, stagger }: ArrivalStartsOptions) =>
  Array.map(keys, (key, index) => {
    const delay = stagger ? staggerDelay({ batch: { size: keys.length }, index }) : 0;

    return [key, now + delay] as const;
  });

export const createArrivalLedger = ({ stagger, playMs }: ArrivalLedgerOptions): ArrivalLedger => {
  const starts = new Map<string, number>();
  const state: LedgerState = { previous: null };
  const live = (startAt: number, now: number) => startAt + playMs > now;

  const pending = (key: string, now: number) => {
    const startAt = starts.get(key);

    return startAt !== undefined && live(startAt, now) ? startAt : null;
  };

  return {
    observe: (snapshot, now) => {
      const { previous } = state;
      state.previous = snapshot;

      for (const [key, startAt] of starts) if (!live(startAt, now)) starts.delete(key);
      if (previous === null) return;

      const keys = arrivedKeys(previous, snapshot);

      for (const [key, startAt] of arrivalStarts({ keys, now, stagger })) starts.set(key, startAt);
    },
    pending,
    claim: (key, now) => {
      const startAt = pending(key, now);
      starts.delete(key);

      return startAt;
    },
  };
};

import type { PromiseSettlement } from "./types.ts";
import { Array, Option, Record } from "effect";
import { historyPromiseAllowed } from "./history.ts";

export interface HistoryClock {
  readonly saidAtMs: Readonly<Record<string, number>>;
  readonly nowMs: number;
}

interface DatedLine {
  readonly messageId: string;
  readonly dueAt: Option.Option<Date>;
}

export const saidAtOf = ({ saidAtMs }: HistoryClock, messageId: string) =>
  Option.map(Record.get(saidAtMs, messageId), (atMs) => new Date(atMs));

const allowedFrom =
  ({ saidAtMs, nowMs }: HistoryClock) =>
  ({ messageId, dueAt }: DatedLine) =>
    Option.exists(Record.get(saidAtMs, messageId), (messageAtMs) =>
      historyPromiseAllowed({
        messageAtMs,
        dueAtMs: Option.map(dueAt, (at) => at.getTime()),
        nowMs,
      }),
    );

export interface KeepHistoryPromisesOptions {
  readonly settlement: PromiseSettlement;
  readonly clock: HistoryClock;
}

export const keepHistoryPromises = ({ settlement, clock }: KeepHistoryPromisesOptions) => {
  const allowed = allowedFrom(clock);

  return {
    ...settlement,
    promises: Array.filter(settlement.promises, allowed),
    revisions: Array.filter(settlement.revisions, allowed),
  };
};

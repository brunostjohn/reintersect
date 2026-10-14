import type { ScriptEvent } from "./events.ts";
import type { ChatScript } from "./schema.ts";
import { Array, Order } from "effect";

const byTime = Order.mapInput(Order.number, ({ atMs }: { readonly atMs: number }) => atMs);

export const sortByTime = <A extends { readonly atMs: number }>(items: ReadonlyArray<A>) =>
  Array.sort(items, byTime);

export const isEventKind =
  <K extends ScriptEvent["kind"]>(kind: K) =>
  (event: ScriptEvent): event is Extract<ScriptEvent, { kind: K }> =>
    event.kind === kind;

export const isScriptMessage = isEventKind("message");

export const eventsUntil = (script: ChatScript, atMs: number) =>
  Array.takeWhile(sortByTime(script.events), (event) => event.atMs <= atMs);

export const scriptMessages = (script: ChatScript) =>
  Array.filter(sortByTime(script.events), isScriptMessage);

export const messagesUntil = (script: ChatScript, atMs: number) =>
  Array.filter(eventsUntil(script, atMs), isScriptMessage);

export const scriptDurationMs = (script: ChatScript) =>
  Array.reduce(script.events, 0, (latest, { atMs }) => Math.max(latest, atMs));

export const timestampAt = (script: ChatScript, atMs: number) =>
  new Date(Date.parse(script.startAt) + atMs).toISOString();

export const goldLabels = (script: ChatScript) =>
  new Map(Array.map(scriptMessages(script), ({ id, gold }) => [id, gold] as const));

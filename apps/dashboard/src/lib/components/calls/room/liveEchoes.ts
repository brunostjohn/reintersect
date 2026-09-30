import type { CallEcho } from "$lib/components/calls/types";
import { Array, Order } from "effect";

const newestFirst = Order.reverse(
  Order.mapInput(Order.number, ({ observedAt }: CallEcho) => observedAt),
);

const hasEcho = (echoes: readonly CallEcho[], id: string) =>
  Array.some(echoes, (echo) => echo.id === id);

export const prependEcho = (echoes: readonly CallEcho[], echo: CallEcho) =>
  hasEcho(echoes, echo.id) ? echoes : Array.sort(Array.prepend(echoes, echo), newestFirst);

export const unknownEchoes = (current: readonly CallEcho[], loaded: readonly CallEcho[]) =>
  Array.filter(
    Array.dedupeWith(Array.reverse(loaded), (left, right) => left.id === right.id),
    (echo) => !hasEcho(current, echo.id),
  );

export const appendEchoes = (current: readonly CallEcho[], unknown: readonly CallEcho[]) =>
  Array.sort(Array.appendAll(current, unknown), newestFirst);

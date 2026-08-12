import type { StackLease, StackRuntime } from "#types";
import { Clock, Effect, Option } from "effect";

export const ownershipToken = Effect.fn("devStack.ownershipToken")(function* (
  runtime: StackRuntime,
  lease: StackLease,
) {
  const now = yield* Clock.currentTimeMillis;
  return `${lease.slug}-${runtime.pid}-${now}`;
});

export const ownershipTokenPid = (token: string) =>
  Option.fromNullable(/-(\d+)-\d+$/u.exec(token)?.[1]).pipe(Option.map(Number));

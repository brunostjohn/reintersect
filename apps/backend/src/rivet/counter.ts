import { Action } from "@reintersect/rivetkit-effect";
import { actor } from "rivetkit";

interface CounterState {
  count: number;
}

interface CounterContext {
  readonly state: CounterState;
  broadcast: (name: string, ...args: unknown[]) => void;
}

const increment = Action.effect(function* (c: CounterContext, x: number) {
  yield* Action.updateState(c, (s) => {
    s.count += x;
  });
  const s = yield* Action.state(c);
  yield* Action.broadcast(c, "newCount", s.count);

  return s.count;
});

const getCount = Action.effect(function* (c: CounterContext) {
  const s = yield* Action.state(c);

  return s.count;
});

export const counter = actor({
  state: { count: 0 } satisfies CounterState,
  actions: { increment, getCount },
});

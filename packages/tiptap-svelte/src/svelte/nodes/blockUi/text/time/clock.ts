import { Duration } from "effect";
import { createSubscriber } from "svelte/reactivity";

const RELATIVE_TICK_MS = Duration.toMillis(Duration.seconds(30));

const subscribe = createSubscriber((update) => {
  const timer = setInterval(update, RELATIVE_TICK_MS);

  return () => clearInterval(timer);
});

export const relativeNow = () => {
  subscribe();

  return Date.now();
};

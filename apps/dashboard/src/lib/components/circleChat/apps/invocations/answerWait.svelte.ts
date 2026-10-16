import { SLOW_ANSWER_MS } from "./appInvocationText";

export const useAnswerWait = (since: () => number) => {
  let waited = $state(false);

  $effect(() => {
    const remaining = since() + SLOW_ANSWER_MS - Date.now();

    waited = remaining <= 0;
    if (remaining <= 0) return;

    const timer = setTimeout(() => {
      waited = true;
    }, remaining);

    return () => clearTimeout(timer);
  });

  return {
    get waited() {
      return waited;
    },
  };
};

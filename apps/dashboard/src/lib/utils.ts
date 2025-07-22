type ReducedEvent = Pick<Event, "stopImmediatePropagation" | "stopPropagation" | "preventDefault">;

export const createNonPropagatingHandler =
  <E extends ReducedEvent>(fn: (e: E) => void | (() => void) | Promise<void>) =>
  (e: E) => {
    e.stopImmediatePropagation();
    e.stopPropagation();
    e.preventDefault();
    fn(e);
  };

export type TimeoutId = ReturnType<typeof setTimeout>;
export type IntervalId = ReturnType<typeof setInterval>;

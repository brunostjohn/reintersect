export const IDLE_ARM_TIMEOUT_MS = 2000;

export const useIdleArmed = (
  timeoutMs: number = IDLE_ARM_TIMEOUT_MS,
  armAfter: () => boolean = () => true,
) => {
  let armed = $state(false);

  $effect(() => {
    if (armed || !armAfter()) return;

    const request = globalThis.requestIdleCallback;
    if (request === undefined) {
      const timer = setTimeout(() => {
        armed = true;
      }, timeoutMs);
      return () => clearTimeout(timer);
    }

    const handle = request(
      () => {
        armed = true;
      },
      { timeout: timeoutMs },
    );
    return () => globalThis.cancelIdleCallback(handle);
  });

  return {
    get current() {
      return armed;
    },
  };
};

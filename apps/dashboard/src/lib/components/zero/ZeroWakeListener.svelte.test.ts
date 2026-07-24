import { cleanup, render } from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ZeroWakeListener from "$lib/components/zero/ZeroWakeListener.svelte";

const zeroMocks = vi.hoisted(() => ({
  wakeUp: vi.fn(),
}));

vi.mock("@reintersect/zero-svelte", () => ({
  useZero: () => ({ wakeUp: zeroMocks.wakeUp }),
}));

const setServiceWorker = (serviceWorker: EventTarget) => {
  Object.defineProperty(navigator, "serviceWorker", {
    configurable: true,
    value: serviceWorker,
  });
};

describe("ZeroWakeListener", () => {
  beforeEach(() => {
    setServiceWorker(new EventTarget());
  });

  afterEach(() => {
    cleanup();
    zeroMocks.wakeUp.mockReset();
    Reflect.deleteProperty(navigator, "serviceWorker");
  });

  it("wakes Zero for the exact service-worker message", async () => {
    render(ZeroWakeListener);
    await tick();

    navigator.serviceWorker.dispatchEvent(
      new MessageEvent("message", { data: { type: "unrelated" } }),
    );
    navigator.serviceWorker.dispatchEvent(
      new MessageEvent("message", { data: { type: "wakeUpZero" } }),
    );

    expect(zeroMocks.wakeUp).toHaveBeenCalledOnce();
    expect(zeroMocks.wakeUp).toHaveBeenCalledWith();
  });
});

import { flushSync } from "svelte";
import { describe, expect, it } from "vitest";
import { AppStartup } from "./appStartup.svelte";

describe("app startup", () => {
  it("waits for every mounted dependency and stays revealed after later reads", () => {
    let routeReady = $state(false);
    const startup = new AppStartup();
    const observed: boolean[] = [];
    const stop = $effect.root(() => {
      startup.register(() => true);
      startup.register(() => routeReady);
      $effect(() => {
        observed.push(startup.ready);
      });
    });
    flushSync();
    expect(startup.pending).toBe(true);
    expect(observed).toEqual([false]);
    routeReady = true;
    flushSync();
    expect(observed).toEqual([false, true]);
    startup.reveal();
    routeReady = false;
    flushSync();
    expect(startup.pending).toBe(false);
    stop();
  });

  it("releases unmounted dependencies and allows an offline or timeout reveal", () => {
    const startup = new AppStartup();
    startup.register(() => true);
    const unregister = startup.register(() => false);
    expect(startup.ready).toBe(false);
    unregister();
    expect(startup.ready).toBe(true);
    startup.register(() => false);
    startup.reveal();
    expect(startup.pending).toBe(false);
    expect(new AppStartup().pending).toBe(true);
  });
});

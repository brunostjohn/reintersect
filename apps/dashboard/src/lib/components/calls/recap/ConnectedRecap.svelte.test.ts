import { cleanup, render } from "@testing-library/svelte";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { mirrorStateFixtures } from "$lib/components/calls/block/mirrorFixtures";
import ConnectedRecapPlayground from "./ConnectedRecapPlayground.svelte";

class NoopResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

const mocks = vi.hoisted(() => ({ capture: vi.fn() }));

vi.mock("$lib/analytics", () => ({ analytics: { capture: mocks.capture } }));

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", NoopResizeObserver);
});

afterEach(() => {
  cleanup();
  mocks.capture.mockClear();
  vi.unstubAllGlobals();
});

it("reports the host's call and names the mirror apart when a mirrored summary opens", () => {
  const mirror = mirrorStateFixtures(Date.now()).ended_summary;

  render(ConnectedRecapPlayground, { mirror, source: "card" });

  expect(mocks.capture).toHaveBeenCalledWith(
    "call_summary_opened",
    expect.objectContaining({ call_id: mirror.originCallId, target_call_mirror_id: mirror.id }),
  );
  expect(mocks.capture).not.toHaveBeenCalledWith(
    "call_summary_opened",
    expect.objectContaining({ call_id: mirror.id }),
  );
});

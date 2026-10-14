import { cleanup, render } from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import RingHost from "./RingHost.svelte";

interface QueryRequest {
  readonly query?: { readonly queryName?: string };
}

const mocks = vi.hoisted(() => ({
  startupIdle: { current: false } as { current: boolean },
  requested: new Set<string>(),
}));

vi.mock("$app/navigation", () => ({ goto: vi.fn() }));
vi.mock("$app/state", () => ({ page: { url: new URL("http://localhost/") } }));
vi.mock("$lib/hooks/useStartupIdle.svelte", () => ({ useStartupIdle: () => mocks.startupIdle }));
vi.mock("$lib/hooks/useCircleChatFlag.svelte", () => ({
  useCircleChatFlag: () => ({ flagValue: true }),
}));
vi.mock("$lib/presence", () => ({ usePresence: () => undefined }));
vi.mock("$lib/components/calls/dm/dmCallStart.svelte", () => ({
  useDmCallStart: () => ({ start: vi.fn() }),
}));
vi.mock("./ringTone", () => ({ startRingTone: () => () => undefined }));
vi.mock("$lib/components/zero", () => ({
  useZeroMutation: () => ({ mutate: vi.fn() }),
  useZeroQuery: (query: () => QueryRequest | undefined) => ({
    get current() {
      const name = query()?.query?.queryName;

      if (name !== undefined) mocks.requested.add(name);
      return undefined;
    },
  }),
}));

beforeEach(() => {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => false,
  }));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  mocks.requested.clear();
});

test("asks for incoming rings only once startup has revealed and gone idle", async () => {
  const gate = $state({ current: false });
  mocks.startupIdle = gate;
  render(RingHost);
  await tick();

  expect(mocks.requested.has("calls.ringingForMe")).toBe(false);

  gate.current = true;
  await tick();

  expect(mocks.requested.has("calls.ringingForMe")).toBe(true);
});

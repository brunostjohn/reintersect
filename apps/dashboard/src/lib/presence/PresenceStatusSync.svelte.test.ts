import { cleanup, render, screen } from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, expect, test, vi } from "vitest";
import { presenceFixture } from "$lib/story/turnStateFixtures";
import Harness from "./PresenceStatusSyncHarness.test.svelte";

interface QueryRequest {
  readonly query?: { readonly queryName?: string };
}

const SELF = "member-self";

const mocks = vi.hoisted(() => ({
  startupIdle: { current: false } as { current: boolean },
  requested: new Set<string>(),
  rows: {} as Record<string, unknown>,
}));

vi.mock("$lib/hooks/useStartupIdle.svelte", () => ({ useStartupIdle: () => mocks.startupIdle }));
vi.mock("$lib/components/authGuard/context", () => ({
  useAuthContext: () => ({ memberId: "member-self" }),
}));
vi.mock("$lib/realtimeActivity/context", () => ({
  useRealtimeActivity: () => ({
    presence: {
      track: () => undefined,
      online: true,
      idle: false,
      isOnline: () => true,
      isIdle: () => false,
    },
  }),
}));
vi.mock("$lib/components/zero", () => ({
  useZeroQuery: (query: () => QueryRequest | undefined) => ({
    get current() {
      const name = query()?.query?.queryName;

      if (name === undefined) return undefined;

      mocks.requested.add(name);
      return mocks.rows[name];
    },
  }),
}));

const dnd = (id: string, dndCallsRing: boolean) => ({
  id,
  dndCallsRing,
  ...presenceFixture({ id, presenceOverride: "dnd" }),
});

const presence = () => screen.getByTestId("presence").dataset;

afterEach(() => {
  cleanup();
  mocks.requested.clear();
});

test("knows the viewer's own status from the first batch and everyone else's after startup idles", async () => {
  const gate = $state({ current: false });
  mocks.startupIdle = gate;
  mocks.rows = {
    "people.meMember": dnd(SELF, false),
    "people.memberStatuses": [dnd(SELF, false), dnd("member-ada", true)],
  };
  render(Harness);
  await tick();

  expect(presence().mine).toBe("dnd");
  expect(presence().silencesRings).toBe("true");
  expect(presence().teammate).toBe("online");
  expect(mocks.requested.has("people.memberStatuses")).toBe(false);

  gate.current = true;
  await tick();

  expect(mocks.requested.has("people.memberStatuses")).toBe(true);
  expect(presence().teammate).toBe("dnd");
  expect(presence().mine).toBe("dnd");
});

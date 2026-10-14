import { flushSync } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAppStreamVisit } from "./useAppStreamVisit.svelte";

const mocks = vi.hoisted(() => ({
  mutate: vi.fn(),
  startup: undefined as { pending: boolean } | undefined,
}));

vi.mock("$lib/stores/appStartup.svelte", () => ({ useAppStartup: () => mocks.startup }));

vi.mock("@reintersect/zero", () => ({ mutators: { appStream: { markSeen: "markSeen" } } }));
vi.mock("@reintersect/zero/mutations", () => ({ APP_STREAM_MARK_SEEN_MAX_STREAMS: 50 }));
vi.mock("$lib/components/zero", () => ({ useZeroMutation: () => ({ mutate: mocks.mutate }) }));

interface VisitState {
  teamId: string | null;
  streams: ReadonlyArray<string> | null;
  unseen: ReadonlyMap<string, number> | undefined;
  throughActivityAt: number | null;
}

const state = $state<VisitState>({
  teamId: "team-1",
  streams: null,
  unseen: undefined,
  throughActivityAt: null,
});

const roots: Array<() => void> = [];

const mount = () => {
  const visit = { current: undefined as ReturnType<typeof useAppStreamVisit> | undefined };
  roots.push(
    $effect.root(() => {
      visit.current = useAppStreamVisit(() => state);
    }),
  );
  flushSync();

  return () => visit.current as ReturnType<typeof useAppStreamVisit>;
};

const markedStreams = (call: number) =>
  mocks.mutate.mock.calls[call]?.[0].streams.map(
    ({ appStreamId }: { appStreamId: string }) => appStreamId,
  );

beforeEach(() => {
  mocks.mutate.mockClear();
  mocks.startup = undefined;
  state.teamId = "team-1";
  state.streams = null;
  state.unseen = undefined;
  state.throughActivityAt = null;
});

afterEach(() => {
  for (const cleanup of roots.splice(0)) cleanup();
});

describe("useAppStreamVisit", () => {
  it("holds the visit's starting counts after the streams are marked seen", () => {
    const visit = mount();

    state.unseen = new Map([
      ["github", 3],
      ["sentry", 1],
    ]);
    flushSync();
    state.unseen = new Map();
    flushSync();

    expect(visit().countFor("github")).toBe(3);
    expect(visit().countFor("sentry")).toBe(1);
    expect(visit().countFor("linear")).toBe(0);
  });

  it("recaptures the baseline when the circle changes", () => {
    const visit = mount();

    state.unseen = new Map([["github", 3]]);
    flushSync();
    state.teamId = "team-2";
    state.unseen = new Map([["vercel", 2]]);
    flushSync();

    expect(visit().countFor("github")).toBe(0);
    expect(visit().countFor("vercel")).toBe(2);
  });

  it("reports zero for streams selected during this visit", () => {
    const visit = mount();

    state.unseen = new Map([
      ["github", 3],
      ["sentry", 1],
    ]);
    state.streams = ["github"];
    flushSync();
    state.streams = null;
    flushSync();

    expect(visit().countFor("github")).toBe(0);
    expect(visit().countFor("sentry")).toBe(1);
  });

  it("marks the streams in scope seen once the rows render", () => {
    mount();

    state.unseen = new Map([
      ["github", 3],
      ["sentry", 1],
    ]);
    flushSync();
    expect(mocks.mutate).not.toHaveBeenCalled();

    state.throughActivityAt = 1_700_000_000_000;
    flushSync();

    expect(mocks.mutate).toHaveBeenCalledTimes(1);
    expect(mocks.mutate.mock.calls[0]?.[0]).toMatchObject({
      teamId: "team-1",
      throughActivityAt: 1_700_000_000_000,
    });
    expect(markedStreams(0)).toStrictEqual(["github", "sentry"]);
  });

  it("marks only the selected streams", () => {
    mount();

    state.unseen = new Map([
      ["github", 3],
      ["sentry", 1],
      ["linear", 2],
    ]);
    state.streams = ["sentry", "linear"];
    state.throughActivityAt = 10;
    flushSync();

    expect(markedStreams(0)).toStrictEqual(["sentry", "linear"]);
  });

  it("marks once per key and again when new activity arrives", () => {
    mount();

    state.unseen = new Map([["github", 2]]);
    state.throughActivityAt = 10;
    flushSync();
    state.unseen = new Map([["github", 2]]);
    flushSync();
    expect(mocks.mutate).toHaveBeenCalledTimes(1);

    state.unseen = new Map();
    flushSync();
    state.unseen = new Map([["github", 2]]);
    state.throughActivityAt = 30;
    flushSync();

    expect(mocks.mutate).toHaveBeenCalledTimes(2);
    expect(mocks.mutate.mock.calls[1]?.[0].throughActivityAt).toBe(30);
  });

  it("marks a stream selected this visit again when a new event is shown", () => {
    const visit = mount();

    state.streams = ["github"];
    state.unseen = new Map([["github", 1]]);
    state.throughActivityAt = 10;
    flushSync();
    expect(mocks.mutate).toHaveBeenCalledTimes(1);

    state.unseen = new Map([["github", 1]]);
    state.throughActivityAt = 20;
    flushSync();

    expect(mocks.mutate).toHaveBeenCalledTimes(2);
    expect(mocks.mutate.mock.calls[1]?.[0].throughActivityAt).toBe(20);
    expect(markedStreams(1)).toStrictEqual(["github"]);
    expect(visit().countFor("github")).toBe(0);
  });

  it("never marks without unseen conversations", () => {
    mount();

    state.unseen = new Map();
    state.throughActivityAt = 10;
    flushSync();

    expect(mocks.mutate).not.toHaveBeenCalled();
  });
});

it("retains initial counts but waits for startup reveal before marking activity seen", () => {
  const startup = $state({ pending: true });
  mocks.startup = startup;
  state.unseen = new Map([["github", 3]]);
  state.throughActivityAt = 10;
  const visit = mount();
  expect(visit().countFor("github")).toBe(3);
  expect(mocks.mutate).not.toHaveBeenCalled();
  startup.pending = false;
  flushSync();
  expect(mocks.mutate).toHaveBeenCalledOnce();
  expect(visit().countFor("github")).toBe(3);
});

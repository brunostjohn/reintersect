import type { CallEcho } from "$lib/components/calls/types";
import { flushSync } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ECHO_FIXTURES, nextEcho } from "$lib/components/calls/echo/echoFixtures";
import {
  ECHO_ACTION_DWELL_MS,
  ECHO_DWELL_MS,
  ECHO_FADE_MS,
  ECHO_RELEASE_GRACE_MS,
  EchoPresenter,
} from "./echoPresenter.svelte";

const disposers: Array<() => void> = [];

const start = (initial: readonly CallEcho[] = []) => {
  const source = $state({ echoes: initial, seeded: new Set<string>() });
  const created: EchoPresenter[] = [];

  disposers.push(
    $effect.root(() => {
      created.push(new EchoPresenter({ echoes: () => source.echoes, seeded: () => source.seeded }));
    }),
  );
  flushSync();

  const [presenter] = created;

  if (presenter === undefined) throw new Error("The presenter was not created");

  const arrive = (...echoes: readonly CallEcho[]) => {
    source.echoes = [...echoes, ...source.echoes];
    flushSync();
  };

  const replay = (...echoes: readonly CallEcho[]) => {
    source.seeded = new Set([...source.seeded, ...echoes.map(({ id }) => id)]);
    source.echoes = [...source.echoes, ...echoes];
    flushSync();
  };

  return { source, presenter, arrive, replay };
};

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  for (const dispose of disposers.splice(0)) dispose();
  vi.useRealTimers();
});

describe("EchoPresenter", () => {
  it("shows the first echo that arrives", () => {
    const first = nextEcho(0);
    const { presenter, arrive } = start();

    arrive(first);

    expect(presenter.current).toEqual(first);
    expect(presenter.queuedCount).toBe(0);
  });

  it("queues a second echo behind the one on screen", () => {
    const first = nextEcho(0);
    const { presenter, arrive } = start();

    arrive(first);
    arrive(nextEcho(1));

    expect(presenter.current).toEqual(first);
    expect(presenter.queuedCount).toBe(1);
  });

  it("advances to the queued echo after the dwell and the fade", () => {
    const second = nextEcho(1);
    const { presenter, arrive } = start();

    arrive(nextEcho(0));
    arrive(second);
    vi.advanceTimersByTime(ECHO_DWELL_MS);

    expect(presenter.current).toBeNull();
    expect(presenter.queuedCount).toBe(1);

    vi.advanceTimersByTime(ECHO_FADE_MS);

    expect(presenter.current).toEqual(second);
    expect(presenter.queuedCount).toBe(0);

    vi.advanceTimersByTime(ECHO_DWELL_MS + ECHO_FADE_MS);

    expect(presenter.current).toBeNull();
  });

  it("keeps a line with an action on screen longer", () => {
    const { missing } = ECHO_FIXTURES;
    const { presenter, arrive } = start();

    arrive(missing);
    vi.advanceTimersByTime(ECHO_DWELL_MS);

    expect(presenter.current).toEqual(missing);

    vi.advanceTimersByTime(ECHO_ACTION_DWELL_MS - ECHO_DWELL_MS);

    expect(presenter.current).toBeNull();
  });

  it("holds the echo while it's hovered", () => {
    const first = nextEcho(0);
    const { presenter, arrive } = start();

    arrive(first);
    vi.advanceTimersByTime(ECHO_DWELL_MS - 1);
    presenter.hold();
    vi.advanceTimersByTime(ECHO_DWELL_MS * 4);

    expect(presenter.current).toEqual(first);
  });

  it("resumes after release with a short grace", () => {
    const first = nextEcho(0);
    const { presenter, arrive } = start();

    arrive(first);
    presenter.hold();
    vi.advanceTimersByTime(ECHO_DWELL_MS * 2);
    presenter.release();
    vi.advanceTimersByTime(ECHO_RELEASE_GRACE_MS - 1);

    expect(presenter.current).toEqual(first);

    vi.advanceTimersByTime(1);

    expect(presenter.current).toBeNull();
  });

  it("ignores a release without a hold", () => {
    const first = nextEcho(0);
    const { presenter, arrive } = start();

    arrive(first);
    presenter.release();
    vi.advanceTimersByTime(ECHO_RELEASE_GRACE_MS);

    expect(presenter.current).toEqual(first);
  });

  it("leaves echoes that were already in the room to the Now list", () => {
    const { presenter } = start([nextEcho(0), nextEcho(1)]);

    expect(presenter.current).toBeNull();
  });

  it("treats a batch of echoes as catch-up rather than news", () => {
    const { presenter, arrive } = start();

    arrive(nextEcho(2), nextEcho(1), nextEcho(0));

    expect(presenter.current).toBeNull();
    expect(presenter.queuedCount).toBe(0);
  });

  it("leaves a single echo replayed from the live state after mount to the Now list", () => {
    const { presenter, replay } = start();

    replay(nextEcho(0));

    expect(presenter.current).toBeNull();
    expect(presenter.queuedCount).toBe(0);
  });

  it("still shows an echo that arrives live after a replay", () => {
    const fresh = nextEcho(1);
    const { presenter, arrive, replay } = start();

    replay(nextEcho(0));
    arrive(fresh);

    expect(presenter.current).toEqual(fresh);
  });

  it("shows a live echo that lands together with replayed ones", () => {
    const fresh = nextEcho(2);
    const { presenter, source } = start();

    source.seeded = new Set([nextEcho(0).id, nextEcho(1).id]);
    source.echoes = [fresh, nextEcho(1), nextEcho(0)];
    flushSync();

    expect(presenter.current).toEqual(fresh);
  });

  it("never shows the same echo twice", () => {
    const first = nextEcho(0);
    const { presenter, source, arrive } = start();

    arrive(first);
    vi.advanceTimersByTime(ECHO_DWELL_MS + ECHO_FADE_MS);
    source.echoes = [{ ...first }];
    flushSync();

    expect(presenter.current).toBeNull();
    expect(presenter.queuedCount).toBe(0);
  });

  it("stops its timers when its owner goes away", () => {
    const { arrive } = start();

    arrive(nextEcho(0));
    for (const dispose of disposers.splice(0)) dispose();

    expect(vi.getTimerCount()).toBe(0);
  });
});

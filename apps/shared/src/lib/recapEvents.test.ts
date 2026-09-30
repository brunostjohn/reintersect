import { describe, expect, it } from "@effect/vitest";
import { QueryClient } from "@tanstack/svelte-query";
import { Duration, Effect, Exit, Fiber, TestClock } from "effect";
import { afterEach, beforeEach, vi } from "vitest";
import { followRecap, followRecapQueries, recapEventsUrl } from "./recapEvents";

type FakeListener = (event: { readonly data?: string }) => void;

class FakeEventSource {
  static readonly opened: FakeEventSource[] = [];

  readonly listeners = new Map<string, FakeListener[]>();

  readonly close = vi.fn();

  constructor(readonly url: string) {
    FakeEventSource.opened.push(this);
  }

  addEventListener(type: string, listener: FakeListener) {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]);
  }

  dispatch(type: string, event: { readonly data?: string }) {
    this.listeners.get(type)?.forEach((listener) => {
      listener(event);
    });
  }

  status(processingStatus: string) {
    this.dispatch("status", { data: JSON.stringify({ processingStatus }) });
  }

  drop() {
    this.dispatch("error", {});
  }
}

const EVENTS_URL = "https://api.reintersect.test/call-recap/rcp4k2m9x7wait/events";

const settle = Effect.yieldNow().pipe(Effect.repeatN(50));

const latestSource = () => {
  const source = FakeEventSource.opened.at(-1);

  if (source === undefined) throw new Error("no event source was opened");

  return source;
};

const followFake = Effect.gen(function* () {
  const statuses: string[] = [];
  const onLost = vi.fn();
  const open = vi.fn(() => Promise.resolve());

  const fiber = yield* Effect.fork(
    followRecap({
      url: EVENTS_URL,
      onStatus: (status) => statuses.push(status),
      onLost,
      open,
    }),
  );

  yield* settle;

  return { fiber, statuses, onLost, open };
});

beforeEach(() => {
  FakeEventSource.opened.length = 0;
  vi.stubGlobal("EventSource", FakeEventSource);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("recapEventsUrl", () => {
  it("points at the recap's event stream on the backend", () => {
    expect(recapEventsUrl({ backendUrl: "https://api.reintersect.test/", token: "rcp 4k2m" })).toBe(
      "https://api.reintersect.test/call-recap/rcp%204k2m/events",
    );
  });
});

describe("followRecap", () => {
  it.effect("reports each stage as the recap is written", () =>
    Effect.gen(function* () {
      const { statuses, open } = yield* followFake;
      const source = latestSource();

      source.status("transcribing");
      source.status("summarizing");
      yield* settle;

      expect(source.url).toBe(EVENTS_URL);
      expect(statuses).toEqual(["transcribing", "summarizing"]);
      expect(open).not.toHaveBeenCalled();
      expect(source.close).not.toHaveBeenCalled();
    }),
  );

  it.effect("opens the recap once it's ready, then closes the stream", () =>
    Effect.gen(function* () {
      const { fiber, statuses, open } = yield* followFake;
      const source = latestSource();

      source.status("summarizing");
      source.status("ready");
      yield* settle;

      expect(statuses).toEqual(["summarizing", "ready"]);
      expect(open).not.toHaveBeenCalled();

      yield* TestClock.adjust(Duration.seconds(1));
      const exit = yield* Fiber.await(fiber);

      expect(Exit.isSuccess(exit)).toBe(true);
      expect(open).toHaveBeenCalledOnce();
      expect(source.close).toHaveBeenCalledOnce();
    }),
  );

  it.effect.each(["failed", "skipped"] as const)(
    "stops at %s without opening the recap",
    (terminal) =>
      Effect.gen(function* () {
        const { fiber, statuses, open } = yield* followFake;
        const source = latestSource();

        source.status("transcribing");
        source.status(terminal);
        yield* TestClock.adjust(Duration.seconds(1));
        const exit = yield* Fiber.await(fiber);

        expect(Exit.isSuccess(exit)).toBe(true);
        expect(statuses).toEqual(["transcribing", terminal]);
        expect(open).not.toHaveBeenCalled();
        expect(source.close).toHaveBeenCalledOnce();
      }),
  );

  it.effect("ignores events it can't read", () =>
    Effect.gen(function* () {
      const { statuses } = yield* followFake;
      const source = latestSource();

      source.dispatch("status", { data: "not json" });
      source.status("archived");
      source.status("summarizing");
      yield* settle;

      expect(statuses).toEqual(["summarizing"]);
    }),
  );

  it.effect("closes the stream when the page goes away", () =>
    Effect.gen(function* () {
      const { fiber } = yield* followFake;
      const source = latestSource();

      yield* Fiber.interrupt(fiber);

      expect(source.close).toHaveBeenCalledOnce();
    }),
  );

  it.effect("reconnects after the stream drops and picks up the current stage", () =>
    Effect.gen(function* () {
      const { statuses, onLost } = yield* followFake;
      const first = latestSource();

      first.status("transcribing");
      first.drop();
      yield* settle;

      expect(first.close).toHaveBeenCalledOnce();
      expect(FakeEventSource.opened).toHaveLength(1);

      yield* TestClock.adjust(Duration.seconds(2));
      yield* settle;

      const second = latestSource();

      second.status("summarizing");
      yield* settle;

      expect(FakeEventSource.opened).toHaveLength(2);
      expect(statuses).toEqual(["transcribing", "summarizing"]);
      expect(onLost).not.toHaveBeenCalled();
    }),
  );

  it.effect("gives up after repeated drops", () =>
    Effect.gen(function* () {
      const { fiber, onLost, open } = yield* followFake;

      for (const _attempt of Array.from({ length: 7 })) {
        latestSource().drop();
        yield* settle;
        yield* TestClock.adjust(Duration.minutes(1));
        yield* settle;
      }

      const exit = yield* Fiber.await(fiber);

      expect(Exit.isSuccess(exit)).toBe(true);
      expect(FakeEventSource.opened).toHaveLength(7);
      expect(onLost).toHaveBeenCalledOnce();
      expect(open).not.toHaveBeenCalled();
    }),
  );
});

describe("followRecapQueries", () => {
  it.effect("refreshes the recap's queries in place once it's ready", () =>
    Effect.gen(function* () {
      const queryClient = new QueryClient();
      const invalidate = vi.spyOn(queryClient, "invalidateQueries");
      const statuses: string[] = [];
      const fiber = yield* Effect.fork(
        followRecapQueries({
          queryClient,
          backendUrl: "https://api.reintersect.test",
          token: "rcp4k2m9x7wait",
          onStatus: (status) => statuses.push(status),
          onLost: vi.fn(),
        }),
      );

      yield* settle;

      const source = latestSource();

      source.status("summarizing");
      source.status("ready");
      yield* settle;

      expect(source.url).toBe(EVENTS_URL);
      expect(invalidate).not.toHaveBeenCalled();

      yield* TestClock.adjust(Duration.seconds(1));
      yield* Fiber.await(fiber);

      expect(statuses).toEqual(["summarizing", "ready"]);
      expect(invalidate).toHaveBeenCalledExactlyOnceWith({
        queryKey: ["recap", "rcp4k2m9x7wait"],
      });
    }),
  );
});

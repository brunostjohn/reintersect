/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import type { ResultType } from "@reintersect/database/zero";
import type { ChatView } from "@/hooks/chat/types";
import { OPEN_TIMEOUT_MS } from "@/hooks/chat/chatPages";
import { resolvesAll, StreamLookups } from "./streamLookups";

interface Card {
  readonly id: string;
  readonly createdAt: number;
}

type CardListener = (card: Card | undefined, resultType: ResultType) => void;

const fakeViews = (local: ReadonlyMap<string, Card>) => {
  const live = new Map<string, CardListener>();
  const opened: string[] = [];

  const open = (key: string): ChatView<Card | undefined> => {
    opened.push(key);

    return {
      addListener: (listener) => {
        live.set(key, listener);
        listener(local.get(key), "unknown");

        return () => {
          live.delete(key);
        };
      },
      destroy: () => {},
    };
  };

  const deliver = (key: string, card: Card | undefined, resultType: ResultType) =>
    live.get(key)?.(card, resultType);

  return { open, live, opened, deliver };
};

const CARD_A = { id: "post-a", createdAt: 100 };
const CARD_B = { id: "post-b", createdAt: 200 };

describe("StreamLookups", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it("opens one view per distinct key and reads local rows on the same call", () => {
    const views = fakeViews(new Map([["post-a", CARD_A]]));
    const lookups = new StreamLookups({ open: views.open, now: () => 0 });

    lookups.sync(["post-a", "post-a", "post-b"]);

    expect(views.opened).toEqual(["post-a", "post-b"]);
    expect(lookups.getSnapshot().rows.get("post-a")).toBe(CARD_A);
    expect([...lookups.getSnapshot().resolved]).toEqual(["post-a"]);
  });

  it("resolves a key once it has a row or the server confirms it has none", () => {
    const views = fakeViews(new Map([["post-a", CARD_A]]));
    const lookups = new StreamLookups({ open: views.open, now: () => 0 });
    const listener = jest.fn();
    lookups.subscribe(listener);

    lookups.sync(["post-a", "post-b"]);
    views.deliver("post-b", undefined, "complete");

    expect(resolvesAll(lookups.getSnapshot().resolved, ["post-a", "post-b"])).toBe(true);
    expect(lookups.getSnapshot().rows.has("post-b")).toBe(false);
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it("never resolves a key it was not asked for", () => {
    const views = fakeViews(new Map([["post-a", CARD_A]]));
    const lookups = new StreamLookups({ open: views.open, now: () => 0 });

    lookups.sync(["post-a"]);

    expect(resolvesAll(lookups.getSnapshot().resolved, ["post-a", "post-c"])).toBe(false);
  });

  it("stops holding a key the server has not answered after the open timeout", () => {
    const clock = { now: 0 };
    const views = fakeViews(new Map());
    const lookups = new StreamLookups({ open: views.open, now: () => clock.now });

    lookups.sync(["post-a"]);

    expect(lookups.getSnapshot().resolved.has("post-a")).toBe(false);

    clock.now = OPEN_TIMEOUT_MS;
    jest.advanceTimersByTime(OPEN_TIMEOUT_MS);

    expect(lookups.getSnapshot().resolved.has("post-a")).toBe(true);
  });

  it("keeps the snapshot when only a result type changes", () => {
    const views = fakeViews(new Map([["post-a", CARD_A]]));
    const lookups = new StreamLookups({ open: views.open, now: () => 0 });

    lookups.sync(["post-a"]);
    const first = lookups.getSnapshot();
    views.deliver("post-a", CARD_A, "complete");

    expect(lookups.getSnapshot()).toBe(first);
  });

  it("publishes a new row when a card changes and closes keys that leave", () => {
    const views = fakeViews(new Map([["post-a", CARD_A]]));
    const lookups = new StreamLookups({ open: views.open, now: () => 0 });
    const moved = { ...CARD_A, createdAt: 50 };

    lookups.sync(["post-a", "post-b"]);
    views.deliver("post-a", moved, "complete");
    views.deliver("post-b", CARD_B, "complete");

    expect(lookups.getSnapshot().rows.get("post-a")).toBe(moved);

    lookups.sync(["post-b"]);

    expect(views.live.has("post-a")).toBe(false);
    expect([...lookups.getSnapshot().rows.keys()]).toEqual(["post-b"]);
  });

  it("ignores answers from a view it already closed", () => {
    const captured: CardListener[] = [];
    const lookups = new StreamLookups<Card>({
      open: () => ({
        addListener: (listener) => {
          captured.push(listener);
          listener(undefined, "unknown");

          return () => {};
        },
        destroy: () => {},
      }),
      now: () => 0,
    });

    lookups.sync(["post-a"]);
    lookups.closeAll();
    captured[0]?.(CARD_A, "complete");

    expect(lookups.getSnapshot().rows.size).toBe(0);
  });
});

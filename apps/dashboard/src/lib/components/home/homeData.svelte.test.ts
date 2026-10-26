import { Duration } from "effect";
import { flushSync } from "svelte";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { HomeData } from "./homeData.svelte";

interface View {
  current: unknown;
  complete: boolean;
  incompleteWithData: boolean;
  error: unknown;
}

interface NamedQuery {
  readonly query: { readonly queryName: string };
}

const MINUTE = Duration.toMillis(Duration.minutes(1));

const HOUR = Duration.toMillis(Duration.hours(1));

const NOW = Date.UTC(2026, 9, 13, 9, 41, 12);

const mocks = vi.hoisted(() => ({ views: {} as Record<string, View | undefined> }));

vi.mock("$lib/components/zero", () => ({
  useZeroQuery: (query: () => NamedQuery | undefined) => {
    const view = () => {
      const name = query()?.query.queryName;

      return name === undefined ? undefined : mocks.views[name];
    };

    return {
      get current() {
        return view()?.current;
      },
      get complete() {
        return view()?.complete ?? false;
      },
      get incompleteWithData() {
        return view()?.incompleteWithData ?? false;
      },
      get error() {
        return view()?.error;
      },
      refetch: () => undefined,
    };
  },
}));

const complete = (current: unknown): View => ({
  current,
  complete: true,
  incompleteWithData: false,
  error: undefined,
});

const loading = (current: unknown): View => ({
  current,
  complete: false,
  incompleteWithData: false,
  error: undefined,
});

const SINCE_STATE = {
  lastActiveAt: NOW - 2 * MINUTE,
  homeLookedAt: NOW - 2 * MINUTE,
  homeSinceAt: NOW - 3 * HOUR,
};

const AWAY_STATE = {
  ...SINCE_STATE,
  awayStartedAt: NOW - 14 * HOUR,
  awayEndedAt: NOW - 2 * MINUTE,
};

const settledViews = (state: unknown): Record<string, View> => ({
  "home.state": complete(state),
  "home.brief": complete(undefined),
  "home.sinceStatusChanges": complete([]),
  "home.sinceAgentRuns": complete([]),
  "home.riverItems": complete([]),
  "home.aroundCircles": complete([]),
  "activity.openRequestCount": complete([]),
});

const openHome = (views: Record<string, View>) => {
  const state = $state(views);
  mocks.views = state;
  const holder: { home?: HomeData } = {};
  const cleanup = $effect.root(() => {
    holder.home = new HomeData();
  });
  flushSync();
  if (!holder.home) throw new Error("Expected Home data");

  return { cleanup, home: holder.home, views: state };
};

const riverRow = (id: string) => ({
  id,
  subjectKind: "conversation",
  subjectId: `post-${id}`,
  reason: "inConversation",
  title: id,
  titleByMachine: false,
  unread: true,
  hasOpenRequest: false,
  lastEventAt: NOW - MINUTE,
});

const riverIds = (home: HomeData) =>
  home.riverGroups.flatMap(({ entries }) => entries.map(({ id }) => id));

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});

afterEach(() => {
  vi.useRealTimers();
});

test.each([
  "home.sinceStatusChanges",
  "home.sinceAgentRuns",
  "home.riverItems",
  "home.aroundCircles",
  "activity.openRequestCount",
])("stays loading until %s settles, so the since lines never paint empty first", (name) => {
  const { cleanup, home, views } = openHome({
    ...settledViews(SINCE_STATE),
    [name]: loading([]),
  });

  expect(home.status).toBe("loading");

  views[name] = complete([]);

  expect(home.status).toBe("ready");
  cleanup();
});

test("counts cached rows as ready while the server confirms them", () => {
  const { cleanup, home } = openHome({
    ...settledViews(SINCE_STATE),
    "home.sinceStatusChanges": { ...loading([{ id: "cached" }]), incompleteWithData: true },
  });

  expect(home.status).toBe("ready");
  cleanup();
});

test("waits for a recorded away window's brief before painting", () => {
  const { cleanup, home, views } = openHome({
    ...settledViews(AWAY_STATE),
    "home.brief": loading(undefined),
  });

  expect(home.awayWindow).toStrictEqual({
    startedAt: AWAY_STATE.awayStartedAt,
    endedAt: AWAY_STATE.awayEndedAt,
  });
  expect(home.status).toBe("loading");

  views["home.brief"] = complete(undefined);

  expect(home.status).toBe("ready");
  cleanup();
});

test("does not wait on a brief when there is no away window", () => {
  const { cleanup, home } = openHome({
    ...settledViews(SINCE_STATE),
    "home.brief": loading(undefined),
  });

  expect(home.status).toBe("ready");
  cleanup();
});

test("never returns to the skeleton once Home has painted", () => {
  const { cleanup, home, views } = openHome(settledViews(SINCE_STATE));

  expect(home.status).toBe("ready");

  flushSync();
  views["home.riverItems"] = loading([]);

  expect(home.status).toBe("ready");
  cleanup();
});

test("keeps the river to the rows the visit opened with", () => {
  const { cleanup, home, views } = openHome({
    ...settledViews(SINCE_STATE),
    "home.riverItems": loading([riverRow("early")]),
  });

  expect(riverIds(home)).toEqual(["early"]);

  views["home.riverItems"] = complete([riverRow("first")]);
  flushSync();

  expect(riverIds(home)).toEqual(["first"]);

  views["home.riverItems"] = complete([riverRow("later"), riverRow("first")]);
  flushSync();

  expect(riverIds(home)).toEqual(["first"]);
  cleanup();
});

test("shows the error state when the river fails", () => {
  const { cleanup, home } = openHome({
    ...settledViews(SINCE_STATE),
    "home.riverItems": { ...loading([]), error: new Error("river") },
  });

  expect(home.status).toBe("error");
  cleanup();
});

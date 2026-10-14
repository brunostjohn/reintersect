import { cleanup, render } from "@testing-library/svelte";
import { createRawSnippet, flushSync } from "svelte";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { useZeroQuery } from "$lib/components/zero";
import { APP_STARTUP_TIMEOUT_MS } from "$lib/stores/appStartup.svelte";
import AppStartupProvider from "./AppStartupProvider.svelte";

interface QueryState {
  current: unknown;
  stale: boolean;
  complete: boolean;
  incompleteWithData: boolean;
  error: unknown;
}

type QueryStates = Record<string, QueryState>;

vi.mock("$lib/components/zero", () => ({ useZeroQuery: vi.fn() }));
vi.mock("$lib/analytics", () => ({ analytics: { capture: vi.fn() } }));
vi.mock("svelte/motion", () => ({ prefersReducedMotion: { current: true } }));
vi.mock("$lib/constants", async (importOriginal) => ({
  ...(await importOriginal<typeof import("$lib/constants")>()),
  dev: true,
}));

const frames: FrameRequestCallback[] = [];
const SESSION = { memberId: "member-self", orgId: "org-self", userId: "user-self" };

beforeEach(() => {
  frames.length = 0;
  vi.stubGlobal("navigator", { onLine: true });
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    frames.push(callback);
    return frames.length;
  });
  vi.stubGlobal("cancelAnimationFrame", vi.fn());
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const queryNameFor = (query: unknown) => {
  const request = typeof query === "function" ? query(SESSION) : query;
  if (typeof request !== "object" || request === null || !("query" in request)) return undefined;
  return (request.query as { queryName?: string }).queryName;
};

const makeQueryStates = (): QueryStates => ({
  "people.meMember": {
    current: undefined,
    stale: false,
    complete: false,
    incompleteWithData: false,
    error: undefined,
  },
  "orgs.current": {
    current: undefined,
    stale: false,
    complete: false,
    incompleteWithData: false,
    error: undefined,
  },
  "circles.myCircles": {
    current: [],
    stale: false,
    complete: false,
    incompleteWithData: false,
    error: undefined,
  },
  "people.myPeople": {
    current: [],
    stale: false,
    complete: false,
    incompleteWithData: false,
    error: undefined,
  },
  "favourites.mine": {
    current: [],
    stale: false,
    complete: false,
    incompleteWithData: false,
    error: undefined,
  },
});

const setCachedIdentity = (queries: QueryStates) => {
  queries["people.meMember"] = {
    ...queries["people.meMember"],
    current: { id: "member-self", organizationId: "org-self" },
    incompleteWithData: true,
  };
  queries["orgs.current"] = {
    ...queries["orgs.current"],
    current: { id: "org-self" },
    incompleteWithData: true,
  };
};

const setCompleteIdentity = (queries: QueryStates) => {
  setCachedIdentity(queries);
  queries["people.meMember"].complete = true;
  queries["people.meMember"].incompleteWithData = false;
  queries["orgs.current"].complete = true;
  queries["orgs.current"].incompleteWithData = false;
};

const setRenderableCircle = (queries: QueryStates) => {
  queries["circles.myCircles"].current = [{ team: { id: "circle-1" } }];
  queries["circles.myCircles"].incompleteWithData = true;
};

const setup = (configure: (queries: QueryStates) => void) => {
  const queries = $state(makeQueryStates());
  configure(queries);
  vi.mocked(useZeroQuery).mockImplementation((query) => {
    const name = queryNameFor(query);
    if (typeof name !== "string" || queries[name] === undefined) {
      throw new Error(`Unexpected startup query: ${String(name)}`);
    }
    return queries[name] as never;
  });

  const view = render(AppStartupProvider, {
    children: createRawSnippet(() => ({
      render: () => "<main data-testid='app-content'>Home</main>",
    })),
  });

  const finishMount = () => {
    frames[0]?.(0);
    flushSync();
  };

  return { finishMount, queries, view };
};

test("cached identity and a renderable circle release while other navigation reads are unknown", () => {
  const fixture = setup((queries) => {
    setCachedIdentity(queries);
    setRenderableCircle(queries);
  });
  expect(fixture.view.getByTestId("app-startup")).toBeTruthy();

  fixture.finishMount();

  expect(fixture.view.queryByTestId("app-startup")).toBeNull();
  expect(fixture.view.getByTestId("app-content")).toBeTruthy();
});

test("waits when identity has no data even if a circle can render", () => {
  const fixture = setup(setRenderableCircle);
  fixture.finishMount();

  expect(fixture.view.getByTestId("app-startup")).toBeTruthy();
});

test("waits for unresolved cached circle relations", () => {
  const fixture = setup((queries) => {
    setCachedIdentity(queries);
    queries["circles.myCircles"].current = [{ team: undefined }];
    queries["circles.myCircles"].incompleteWithData = true;
  });
  fixture.finishMount();

  expect(fixture.view.getByTestId("app-startup")).toBeTruthy();
});

test("waits for unknown navigation on an empty workspace and releases when it is confirmed empty", () => {
  const fixture = setup(setCompleteIdentity);
  fixture.finishMount();
  expect(fixture.view.getByTestId("app-startup")).toBeTruthy();

  for (const queryName of ["circles.myCircles", "people.myPeople", "favourites.mine"]) {
    fixture.queries[queryName].complete = true;
  }
  flushSync();

  expect(fixture.view.queryByTestId("app-startup")).toBeNull();
});

test("does not release from stale cached identity or navigation results", () => {
  const fixture = setup((queries) => {
    setCachedIdentity(queries);
    setRenderableCircle(queries);
    queries["people.meMember"].stale = true;
    queries["circles.myCircles"].stale = true;
  });
  fixture.finishMount();

  expect(fixture.view.getByTestId("app-startup")).toBeTruthy();
});

interface WarnSpy {
  readonly mock: { readonly calls: ReadonlyArray<ReadonlyArray<unknown>> };
}

const startupWarnings = (warn: WarnSpy) =>
  warn.mock.calls.filter(([message]) => String(message).startsWith("[appStartup]"));

test("names the checks still pending when the startup timeout reveals the app", () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
  const fixture = setup(setRenderableCircle);
  fixture.finishMount();

  expect(startupWarnings(warn)).toEqual([]);

  vi.advanceTimersByTime(APP_STARTUP_TIMEOUT_MS);
  flushSync();

  expect(startupWarnings(warn)).toEqual([
    ["[appStartup] Startup timed out; checks still pending", ["shell"]],
  ]);
});

test("does not warn when the app reveals before the timeout", () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
  const fixture = setup((queries) => {
    setCachedIdentity(queries);
    setRenderableCircle(queries);
  });
  fixture.finishMount();

  vi.advanceTimersByTime(APP_STARTUP_TIMEOUT_MS);
  flushSync();

  expect(startupWarnings(warn)).toEqual([]);
});

/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import { act, renderHook } from "@testing-library/react-native";
import {
  publishRouteSnapshot,
  readRouteSnapshot,
  subscribeRouteSnapshot,
  useRouteSelector,
} from "./routeSnapshot";

const HOME = { pathname: "/", segments: ["(app)", "(tabs)", "(home)"] };

const CIRCLE = {
  pathname: "/circle/launch",
  segments: ["(app)", "(tabs)", "(home)", "circle", "[slug]"],
};

beforeEach(() => {
  publishRouteSnapshot(HOME);
});

describe("route snapshot", () => {
  it("publishes a new route to subscribers", () => {
    const listener = jest.fn();
    const unsubscribe = subscribeRouteSnapshot(listener);

    publishRouteSnapshot(CIRCLE);
    unsubscribe();

    expect(listener).toHaveBeenCalledTimes(1);
    expect(readRouteSnapshot()).toBe(CIRCLE);
  });

  it("ignores a route equal to the current one", () => {
    const listener = jest.fn();
    const unsubscribe = subscribeRouteSnapshot(listener);

    publishRouteSnapshot({ pathname: HOME.pathname, segments: [...HOME.segments] });
    unsubscribe();

    expect(listener).not.toHaveBeenCalled();
    expect(readRouteSnapshot()).toBe(HOME);
  });

  it("publishes a view change on the same route", () => {
    const listener = jest.fn();

    publishRouteSnapshot(CIRCLE);
    const unsubscribe = subscribeRouteSnapshot(listener);

    publishRouteSnapshot({ ...CIRCLE, view: "board" });
    unsubscribe();

    expect(listener).toHaveBeenCalledTimes(1);
    expect(readRouteSnapshot().view).toBe("board");
  });

  it("re-renders a selector only when its selection changes", () => {
    const renders = jest.fn();
    const { result } = renderHook(() => {
      renders();

      return useRouteSelector(({ segments }) => segments.includes("circle"));
    });

    expect(result.current).toBe(false);

    act(() => publishRouteSnapshot({ ...HOME, pathname: "/inbox" }));

    expect(renders).toHaveBeenCalledTimes(1);

    act(() => publishRouteSnapshot(CIRCLE));

    expect(result.current).toBe(true);
    expect(renders).toHaveBeenCalledTimes(2);
  });
});

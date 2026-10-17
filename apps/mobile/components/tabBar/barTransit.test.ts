/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import type { StackRoute } from "@/components/tabBar/barTransit";
import {
  appearTransit,
  barRouteOf,
  barRoutePath,
  cancelTransit,
  effectiveRoute,
  focusTransit,
  isCircleFeedRoute,
  isParked,
  NO_TRANSIT,
  popTransit,
  refreshTransit,
  returnRoute,
  stacksParked,
  stacksReturnRoute,
  withoutRoutes,
} from "@/components/tabBar/barTransit";

const HOME = { key: "home", name: "index" };
const CHAT = { key: "chat", name: "circle/[slug]/index", params: { slug: "launch" } };
const BOARD = { key: "board", name: "circle/[slug]/board", params: { slug: "launch" } };

const stack = (...routes: ReadonlyArray<StackRoute>) => ({ index: routes.length - 1, routes });

const HIDING = new Set([CHAT.key]);

describe("barTransit", () => {
  it("parks while a hiding route is focused and returns to the route below", () => {
    const transit = focusTransit(CHAT, stack(HOME, CHAT));

    expect(isParked(transit, HIDING)).toBe(true);
    expect(returnRoute(transit, HIDING)).toEqual(barRouteOf(HOME));
  });

  it("shows the bar from the first frame of a native pop", () => {
    const pushed = focusTransit(CHAT, stack(HOME, CHAT));
    const popping = popTransit(appearTransit(pushed, HOME), CHAT, stack(HOME, CHAT));

    expect(isParked(popping, HIDING)).toBe(false);
    expect(effectiveRoute(popping)).toEqual(barRouteOf(HOME));
  });

  it("parks again after a cancelled swipe", () => {
    const pushed = focusTransit(CHAT, stack(HOME, CHAT));
    const popping = popTransit(appearTransit(pushed, HOME), CHAT, stack(HOME, CHAT));

    expect(isParked(cancelTransit(popping, CHAT.key), HIDING)).toBe(true);
  });

  it("ignores a disappearing route that is no longer on top", () => {
    const covered = focusTransit(BOARD, stack(HOME, CHAT, BOARD));

    expect(popTransit(covered, CHAT, stack(HOME, CHAT, BOARD))).toBe(covered);
  });

  it("parks when a pop reveals a hiding route", () => {
    const board = focusTransit(BOARD, stack(HOME, CHAT, BOARD));
    const popping = popTransit(appearTransit(board, CHAT), BOARD, stack(HOME, CHAT, BOARD));

    expect(isParked(board, HIDING)).toBe(false);
    expect(isParked(popping, HIDING)).toBe(true);
  });

  it("starts unparked with no route focused", () => {
    expect(isParked(NO_TRANSIT, HIDING)).toBe(false);
    expect(returnRoute(NO_TRANSIT, HIDING)).toBeUndefined();
  });

  it("maps circle routes to their pinned path", () => {
    expect(barRoutePath(barRouteOf(BOARD))).toBe("/circle/launch");
    expect(barRoutePath(barRouteOf(HOME))).toBe("");
  });

  it("parks while an app-stack screen covers the tabs and returns on the pop's first frame", () => {
    const TABS = { key: "tabs", name: "(tabs)" };
    const DM = { key: "dm", name: "person/[id]" };
    const tabs = focusTransit(HOME, stack(HOME));
    const covered = { app: focusTransit(DM, stack(TABS, DM)), tabs };
    const popping = {
      app: popTransit(appearTransit(covered.app, TABS), DM, stack(TABS, DM)),
      tabs,
    };

    expect(stacksParked(covered, HIDING)).toBe(true);
    expect(stacksReturnRoute(covered, HIDING)).toEqual(barRouteOf(HOME));
    expect(stacksParked(popping, HIDING)).toBe(false);
  });

  it("treats the circle index as the feed only while it shows chat", () => {
    expect(isCircleFeedRoute(barRouteOf(CHAT))).toBe(true);
    expect(
      isCircleFeedRoute(barRouteOf({ ...CHAT, params: { slug: "launch", view: "chat" } })),
    ).toBe(true);
    expect(
      isCircleFeedRoute(barRouteOf({ ...CHAT, params: { slug: "launch", view: "board" } })),
    ).toBe(false);
    expect(isCircleFeedRoute(barRouteOf(BOARD))).toBe(false);
  });

  it("refreshes the focused route when its view changes in place", () => {
    const transit = focusTransit(CHAT, stack(HOME, CHAT));
    const switched = { ...CHAT, params: { slug: "launch", view: "board" } };

    expect(refreshTransit(transit, CHAT)).toBe(transit);
    expect(refreshTransit(transit, switched).focused).toEqual(barRouteOf(switched));
    expect(refreshTransit(transit, HOME)).toBe(transit);
  });

  it("drops modal routes from the app stack", () => {
    const TABS = { key: "tabs", name: "(tabs)" };
    const MODAL = { key: "modal", name: "composer" };

    expect(withoutRoutes(stack(TABS, MODAL), new Set(["composer"]))).toEqual({
      index: 0,
      routes: [TABS],
    });
  });
});

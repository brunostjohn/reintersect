/// <reference types="jest" />

import type { ReactNode } from "react";
import { act, renderHook } from "@testing-library/react-native";
import {
  createMenuTouchClaims,
  MenuTouchClaimContext,
  useMenuTouchClaim,
  useMenuTriggerClaims,
} from "./menuTouchClaim";

const claimsWatching = (onClaimedChange: (claimed: boolean) => void) =>
  createMenuTouchClaims({ parent: null, onClaimedChange });

it("disables the menu for the claiming touch and enables it again on release", () => {
  const onClaimedChange = jest.fn();
  const release = claimsWatching(onClaimedChange).claim();

  release();

  expect(onClaimedChange.mock.calls).toEqual([[true], [false]]);
});

it("ignores a second release of the same claim", () => {
  const onClaimedChange = jest.fn();
  const claims = claimsWatching(onClaimedChange);
  const first = claims.claim();
  const second = claims.claim();

  first();
  first();

  expect(onClaimedChange.mock.calls).toEqual([[true]]);

  second();

  expect(onClaimedChange.mock.calls).toEqual([[true], [false]]);
});

it("holds every enclosing menu while a nested trigger is claimed", () => {
  const outerChange = jest.fn();
  const outer = claimsWatching(outerChange);
  const inner = createMenuTouchClaims({ parent: outer, onClaimedChange: jest.fn() });
  const release = inner.claim();

  expect(outerChange.mock.calls).toEqual([[true]]);

  release();
  release();

  expect(outerChange.mock.calls).toEqual([[true], [false]]);
});

it("claims on press-in, releases on press-out and on unmount", () => {
  const onClaimedChange = jest.fn();
  const claims = claimsWatching(onClaimedChange);
  const wrapper = ({ children }: { children: ReactNode }) => (
    <MenuTouchClaimContext.Provider value={claims}>{children}</MenuTouchClaimContext.Provider>
  );
  const { result, unmount } = renderHook(useMenuTouchClaim, { wrapper });

  act(() => result.current.onPressIn());
  act(() => result.current.onPressOut());
  act(() => result.current.onPressIn());
  unmount();

  expect(onClaimedChange.mock.calls).toEqual([[true], [false], [true], [false]]);
});

it("does nothing outside a context menu", () => {
  const { result } = renderHook(useMenuTouchClaim);

  expect(() => {
    result.current.onPressIn();
    result.current.onPressOut();
  }).not.toThrow();
});

it("reports the trigger as claimed while a nested owner holds the touch", () => {
  const { result } = renderHook(() => useMenuTriggerClaims("row-1"));
  const releases: Array<() => void> = [];

  act(() => {
    releases.push(result.current.claims.claim());
  });

  expect(result.current.claimed).toBe(true);

  act(() => {
    for (const release of releases) release();
  });

  expect(result.current.claimed).toBe(false);
});

it("clears every open claim and releases the enclosing menus once", () => {
  const outerChange = jest.fn();
  const innerChange = jest.fn();
  const outer = claimsWatching(outerChange);
  const inner = createMenuTouchClaims({ parent: outer, onClaimedChange: innerChange });
  const first = inner.claim();
  const second = inner.claim();

  inner.clear();
  inner.clear();
  first();
  second();

  expect(innerChange.mock.calls).toEqual([[true], [false]]);
  expect(outerChange.mock.calls).toEqual([[true], [false]]);
});

it("drops the previous row's claims when the trigger is reused for another row", () => {
  const { result, rerender } = renderHook(
    ({ rowKey }: { rowKey: string }) => useMenuTriggerClaims(rowKey),
    {
      initialProps: { rowKey: "row-1" },
    },
  );
  const claimsBefore = result.current.claims;

  act(() => {
    claimsBefore.claim();
  });

  expect(result.current.claimed).toBe(true);

  rerender({ rowKey: "row-1" });

  expect(result.current.claimed).toBe(true);

  rerender({ rowKey: "row-2" });

  expect(result.current.claimed).toBe(false);
  expect(result.current.claims).toBe(claimsBefore);
});

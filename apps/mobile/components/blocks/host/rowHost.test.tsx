/// <reference types="jest" />

import type { ReactNode } from "react";
import type { HostedBlock, HostedMirror } from "./types";
import { act, renderHook } from "@testing-library/react-native";
import { BlockRow, BlockRowHostContext, holdsIntegrationBlock, useBlockRowHost } from "./rowHost";
import { RowLiveness, RowLivenessContext, useRowLiveness } from "./rowLiveness";

const block = { type: "integrationBlock", attrs: { blockId: "block_1" } };

const token = (key: string) => ({ key, index: 0, item: key, isViewable: true, containerId: 0 });

const viewable = (...keys: ReadonlyArray<string>) => ({
  viewableItems: keys.map(token),
  changed: [],
  start: 0,
  end: Math.max(0, keys.length - 1),
  startBuffered: 0,
  endBuffered: Math.max(0, keys.length - 1),
});

const hostedIn =
  (liveness: RowLiveness) =>
  ({ children }: { children: ReactNode }) => (
    <RowLivenessContext value={liveness}>
      <BlockRowHostContext value={{ rowKey: "message_1", width: 314 }}>
        {children}
      </BlockRowHostContext>
    </RowLivenessContext>
  );

describe("holdsIntegrationBlock", () => {
  it("spots a top-level block and ignores plain text", () => {
    expect(holdsIntegrationBlock({ type: "doc", content: [{ type: "paragraph" }, block] })).toBe(
      true,
    );
    expect(holdsIntegrationBlock({ type: "doc", content: [{ type: "paragraph" }] })).toBe(false);
    expect(holdsIntegrationBlock(null)).toBe(false);
  });
});

describe("useRowLiveness", () => {
  it("makes the rows on screen at the list's first report live at once, then waits 250ms", () => {
    const { result } = renderHook(() => useRowLiveness<string>("recent"));
    const [opening, settled] = result.current.viewabilityConfigCallbackPairs;
    const { liveness } = result.current;

    expect(opening?.viewabilityConfig.minimumViewTime).toBe(0);
    expect(settled?.viewabilityConfig.minimumViewTime).toBe(250);

    act(() => opening?.onViewableItemsChanged?.(viewable()));
    act(() => opening?.onViewableItemsChanged?.(viewable("message_1")));
    act(() => opening?.onViewableItemsChanged?.(viewable("message_2")));

    expect(liveness.isVisible("message_1")).toBe(true);
    expect(liveness.isVisible("message_2")).toBe(false);
  });

  it("opens again for a remounted list", () => {
    const { result, rerender } = renderHook(
      ({ listKey }: { listKey: string }) => useRowLiveness<string>(listKey),
      { initialProps: { listKey: "recent" } },
    );

    act(() =>
      result.current.viewabilityConfigCallbackPairs[0]?.onViewableItemsChanged?.(
        viewable("message_1"),
      ),
    );
    rerender({ listKey: "message_9" });
    act(() =>
      result.current.viewabilityConfigCallbackPairs[0]?.onViewableItemsChanged?.(
        viewable("message_9"),
      ),
    );

    expect(result.current.liveness.isVisible("message_9")).toBe(true);
  });
});

describe("useBlockRowHost", () => {
  it("is live with no wake outside a hosted row", () => {
    const { result } = renderHook(() => useBlockRowHost("block_1", true));

    expect(result.current.live).toBe(true);
    expect(result.current.wake).toBeUndefined();
    expect(result.current.hosted).toEqual({ block: undefined, mirror: undefined });
  });

  it("finds the block or Connect mirror its row preloaded", () => {
    const blocks = [{ id: "block_1" }] as unknown as ReadonlyArray<HostedBlock>;
    const mirrors = [{ id: "mirror_1" }] as unknown as ReadonlyArray<HostedMirror>;
    const wrapper = ({ children }: { children: ReactNode }) => (
      <BlockRow rowKey="reply_1" inset={50} blocks={blocks} mirrors={mirrors}>
        {children}
      </BlockRow>
    );
    const hostedFor = (blockId: string) =>
      renderHook(() => useBlockRowHost(blockId, true), { wrapper }).result.current.hosted;

    expect(hostedFor("block_1")).toEqual({ block: blocks[0], mirror: undefined });
    expect(hostedFor("mirror_1")).toEqual({ block: undefined, mirror: mirrors[0] });
  });

  it("goes live once its row is visible and stays live after it scrolls away", () => {
    const liveness = new RowLiveness();
    const { result } = renderHook(() => useBlockRowHost("block_1", true), {
      wrapper: hostedIn(liveness),
    });

    expect(result.current).toMatchObject({ live: false, width: 314 });

    act(() => liveness.track({ viewableItems: [{ key: "message_1" }] }));

    expect(result.current.live).toBe(true);
    expect(result.current.wake).toBeUndefined();

    act(() => liveness.track({ viewableItems: [] }));

    expect(result.current.live).toBe(true);
  });

  it("wakes its row on touch-down without claiming the touch", () => {
    const liveness = new RowLiveness();
    const { result } = renderHook(() => useBlockRowHost("block_1", true), {
      wrapper: hostedIn(liveness),
    });

    expect(result.current.live).toBe(false);

    const claims: Array<boolean | undefined> = [];

    act(() => {
      claims.push(result.current.wake?.());
    });

    expect(claims).toEqual([false]);
    expect(result.current.live).toBe(true);
    expect(liveness.isVisible("message_1")).toBe(true);
  });

  it("never wakes a preview", () => {
    const { result } = renderHook(() => useBlockRowHost("block_1", false), {
      wrapper: hostedIn(new RowLiveness()),
    });

    expect(result.current.live).toBe(false);
    expect(result.current.wake).toBeUndefined();
  });
});

/// <reference types="jest" />

import { renderHook } from "@testing-library/react-native";
import { ROW_LIVE_AFTER_MS, useRowLiveness } from "./rowLiveness";

describe("useRowLiveness viewability configs", () => {
  it("gives each pair its own id and a visible threshold, so Legend List reports rows to both", () => {
    const { result } = renderHook(() => useRowLiveness<string>("recent"));
    const configs = result.current.viewabilityConfigCallbackPairs.map(
      ({ viewabilityConfig }) => viewabilityConfig,
    );

    expect(configs).toEqual([
      { id: "rowOpening", minimumViewTime: 0, itemVisiblePercentThreshold: 1 },
      { id: "rowLive", minimumViewTime: ROW_LIVE_AFTER_MS, itemVisiblePercentThreshold: 1 },
    ]);
    expect(new Set(configs.map(({ id }) => id)).size).toBe(configs.length);
  });
});

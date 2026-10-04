import { Option } from "effect";
import { afterEach, describe, expect, it, vi } from "vitest";
import { readViewerAnchor, writeViewerAnchor } from "./viewerHistory";

const stubNavigation = (initial: unknown) => {
  const entry = { state: initial };

  vi.stubGlobal("navigation", {
    currentEntry: { getState: () => entry.state },
    updateCurrentEntry: ({ state }: { state: unknown }) => {
      entry.state = state;
    },
  });

  return entry;
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("viewer history anchor", () => {
  it("writes the anchor beside existing entry state and reads it back", () => {
    const entry = stubNavigation({ other: 1 });

    writeViewerAnchor("conn_1", { id: "post_7", offset: -48 });

    expect(entry.state).toStrictEqual({
      other: 1,
      "connect-viewer:conn_1": { id: "post_7", offset: -48 },
    });
    expect(readViewerAnchor("conn_1")).toStrictEqual({ id: "post_7", offset: -48 });
  });

  it("keeps anchors for different connections apart", () => {
    stubNavigation(null);

    writeViewerAnchor("conn_1", { id: "post_7", offset: 0 });

    expect(readViewerAnchor("conn_2")).toBeNull();
  });

  it("ignores malformed state", () => {
    stubNavigation({ "connect-viewer:conn_1": { id: 7 } });

    expect(readViewerAnchor("conn_1")).toBeNull();
  });

  it("does nothing without the Navigation API", () => {
    vi.stubGlobal("navigation", undefined);

    expect(readViewerAnchor("conn_1")).toBeNull();
    expect(Option.isNone(writeViewerAnchor("conn_1", { id: "post_7", offset: 0 }))).toBe(true);
  });
});

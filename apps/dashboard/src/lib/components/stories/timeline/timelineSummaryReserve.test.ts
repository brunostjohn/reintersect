import { Option } from "effect";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  rememberedSummaryHeight,
  rememberSummaryHeight,
  SUMMARY_HEIGHT_KEY,
} from "./timelineSummaryReserve";

const memoryStorage = () => {
  const items = new Map<string, string>();

  return {
    items,
    storage: {
      getItem: (key: string) => items.get(key) ?? null,
      setItem: (key: string, value: string) => {
        items.set(key, value);
      },
    },
  };
};

const blockedStorage = {
  getItem: () => {
    throw new Error("blocked");
  },
  setItem: () => {
    throw new Error("blocked");
  },
};

describe("summary height memory", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("remembers the last height the summary took, rounded to whole pixels", () => {
    const { items, storage } = memoryStorage();

    vi.stubGlobal("localStorage", storage);

    expect(rememberSummaryHeight(181.6)).toBe(true);
    expect(items.get(SUMMARY_HEIGHT_KEY)).toBe("182");
    expect(rememberedSummaryHeight()).toEqual(Option.some(182));
  });

  it("remembers a summary that rendered nothing as zero", () => {
    const { storage } = memoryStorage();

    vi.stubGlobal("localStorage", storage);
    rememberSummaryHeight(0);

    expect(rememberedSummaryHeight()).toEqual(Option.some(0));
  });

  it("knows nothing on a first visit or when the stored value is unusable", () => {
    const { items, storage } = memoryStorage();

    vi.stubGlobal("localStorage", storage);

    expect(rememberedSummaryHeight()).toEqual(Option.none());

    items.set(SUMMARY_HEIGHT_KEY, "-40");

    expect(rememberedSummaryHeight()).toEqual(Option.none());

    items.set(SUMMARY_HEIGHT_KEY, "tall");

    expect(rememberedSummaryHeight()).toEqual(Option.none());
  });

  it("knows nothing and stores nothing when storage is blocked", () => {
    vi.stubGlobal("localStorage", blockedStorage);

    expect(rememberedSummaryHeight()).toEqual(Option.none());
    expect(rememberSummaryHeight(120)).toBe(false);
  });
});

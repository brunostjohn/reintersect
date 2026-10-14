import { describe, expect, it } from "vitest";
import { chatFadeMaskStyle, chatListEndInset, isChatAwayFromLatest } from "./chatScroller.svelte";

describe("chatListEndInset", () => {
  it("measures the end inset from the composer's top edge, where the scroller stops", () => {
    expect(chatListEndInset({ endInset: 140, fadeInset: 100, typingSlot: 24 })).toBe(40);
    expect(chatListEndInset({ endInset: 110, fadeInset: 100, typingSlot: 24 })).toBe(24);
  });

  it("keeps the typing slot under a list with no composer", () => {
    expect(chatListEndInset({ endInset: 0, fadeInset: null, typingSlot: 24 })).toBe(24);
  });
});

describe("chatFadeMaskStyle", () => {
  it("keeps an opaque mask at the end so leaving the bottom never adds a layer", () => {
    expect(chatFadeMaskStyle(0).image).toBe(
      "linear-gradient(to bottom, black calc(100% - 0px), black), linear-gradient(black, black)",
    );
  });

  it("caps the linear fade at 75 percent and leaves the scrollbar lane unmasked", () => {
    expect(chatFadeMaskStyle(100)).toEqual({
      image:
        "linear-gradient(to bottom, black calc(100% - 100px), rgb(0 0 0 / 0.25)), linear-gradient(black, black)",
      size: "100% 100%, 16px 100%",
      position: "0 0, 100% 0",
      repeat: "no-repeat",
    });
  });
});

describe("isChatAwayFromLatest", () => {
  const loaded = { total: 12, openingPending: false, provenEnd: true };

  it("is never away before the list has a controller or rows", () => {
    expect(isChatAwayFromLatest({ awayFromBottom: true, controller: undefined })).toBe(false);
    expect(
      isChatAwayFromLatest({
        awayFromBottom: true,
        controller: { ...loaded, total: 0, provenEnd: false },
      }),
    ).toBe(false);
  });

  it("is never away while a landing is veiled", () => {
    expect(
      isChatAwayFromLatest({
        awayFromBottom: true,
        controller: { ...loaded, openingPending: true, provenEnd: false },
      }),
    ).toBe(false);
  });

  it("is away when scrolled up or when the newest rows are not loaded", () => {
    expect(isChatAwayFromLatest({ awayFromBottom: true, controller: loaded })).toBe(true);
    expect(
      isChatAwayFromLatest({ awayFromBottom: false, controller: { ...loaded, provenEnd: false } }),
    ).toBe(true);
    expect(isChatAwayFromLatest({ awayFromBottom: false, controller: loaded })).toBe(false);
  });
});

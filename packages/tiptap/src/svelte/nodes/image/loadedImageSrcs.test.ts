import { expect, test } from "vitest";
import { isImageSrcLoaded, markImageSrcLoaded } from "./loadedImageSrcs";

test("unknown and undefined srcs report unloaded", () => {
  expect(isImageSrcLoaded(undefined)).toBe(false);
  expect(isImageSrcLoaded("https://example.com/never-loaded.png")).toBe(false);
});

test("marked srcs report loaded and undefined marks are ignored", () => {
  markImageSrcLoaded(undefined);
  markImageSrcLoaded("https://example.com/loaded.png");

  expect(isImageSrcLoaded("https://example.com/loaded.png")).toBe(true);
  expect(isImageSrcLoaded(undefined)).toBe(false);
});

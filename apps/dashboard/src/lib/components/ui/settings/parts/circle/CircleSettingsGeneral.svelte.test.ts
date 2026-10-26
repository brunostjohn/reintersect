import { m } from "@reintersect/copy/messages";
import { cleanup, render, screen } from "@testing-library/svelte";
import { afterEach, expect, test, vi } from "vitest";
import CircleGeneralBannerHarness from "./CircleGeneralBannerHarness.test.svelte";

vi.mock("$lib/hooks/useCircleChatFlag.svelte", () => ({
  useCircleChatFlag: () => ({ flagValue: false, resolved: true }),
}));
vi.mock("$lib/hooks/useFeatureFlag.svelte", () => ({
  useFeatureFlag: () => ({ flagValue: false, resolved: true }),
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

test("evicts a generated banner rejected by Avatar's internal image loader", async () => {
  const images: HTMLImageElement[] = [];
  function ImageMock() {
    const image = document.createElement("img");
    images.push(image);
    return image;
  }
  vi.stubGlobal("Image", ImageMock);
  const remove = vi.fn().mockResolvedValue(true);
  vi.stubGlobal("caches", { open: vi.fn().mockResolvedValue({ delete: remove }) });
  render(CircleGeneralBannerHarness);

  const source = "https://avatar.vercel.sh/design-systems";
  await vi.waitFor(() => expect(images.some((image) => image.src === source)).toBe(true));
  expect(remove).not.toHaveBeenCalled();
  images
    .filter((image) => image.src === source)
    .forEach((image) => {
      image.dispatchEvent(new Event("error"));
    });
  await vi.waitFor(() => expect(remove).toHaveBeenCalledWith(source));
  expect(screen.getByText(m.settings_circle_general_banner_empty())).toBeTruthy();
});

import { cleanup, fireEvent, render } from "@testing-library/svelte";
import { afterEach, beforeAll, expect, test, vi } from "vitest";
import { getRedirectUrl } from "$lib/utils";
import ProfileBannerField from "./ProfileBannerField.svelte";

vi.mock("@tanstack/svelte-query", () => ({
  createMutation: () => ({ isPending: false, isError: false, mutate: vi.fn() }),
}));
vi.mock("$lib/effect", () => ({ APIClient: {}, eq: {} }));
vi.mock("$lib/components/zero", () => ({ useZeroMutation: () => ({ mutate: vi.fn() }) }));

beforeAll(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class ResizeObserverStub {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const IMAGE = "member-1/profile-banner/image";

test("uses member-banner variants for the measured settings slot", () => {
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(360);
  const { container } = render(ProfileBannerField, { bannerImage: IMAGE });
  const img = container.querySelector("img");

  expect(img?.getAttribute("src")).toBe(`${getRedirectUrl("member-banner", IMAGE)}?w=2048&f=webp`);
  for (const source of container.querySelectorAll("source, img")) {
    expect(source.getAttribute("sizes")).toBe("360px");
    expect(source.getAttribute("srcset")).toContain("/asset/member-banner/");
    expect(source.getAttribute("srcset")).toContain("2048w");
  }
});

test("falls back to the original member banner after a variant fails", async () => {
  const { container } = render(ProfileBannerField, { bannerImage: IMAGE });
  const variant = container.querySelector("img");

  expect(variant).not.toBeNull();
  if (!variant) return;

  await fireEvent.error(variant);

  const original = container.querySelector("img");
  expect(original?.getAttribute("src")).toBe(getRedirectUrl("member-banner", IMAGE));
  expect(original?.hasAttribute("srcset")).toBe(false);
  expect(container.querySelector("source")).toBeNull();
});

test.each([
  "blob:https://app.example.com/preview",
  "data:image/png;base64,AAAA",
  "https://images.example.com/banner.png?signature=unchanged",
])("preserves local and direct previews: %s", (bannerImage) => {
  const { container } = render(ProfileBannerField, { bannerImage });
  const img = container.querySelector("img");

  expect(img?.getAttribute("src")).toBe(bannerImage);
  expect(img?.hasAttribute("srcset")).toBe(false);
  expect(container.querySelector("source")).toBeNull();
});

test("does not render an image for an empty banner", () => {
  const { container } = render(ProfileBannerField, { bannerImage: null });

  expect(container.querySelector("img")).toBeNull();
});

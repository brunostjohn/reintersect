import { cleanup, render } from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, expect, test, vi } from "vitest";
import { buildBannerPictureSources } from "$lib/attachments/imageSources";
import AppPrefetches from "./AppPrefetches.svelte";

const { queryMock } = vi.hoisted(() => ({ queryMock: vi.fn() }));

vi.mock("$lib/components/zero", () => ({ useZeroQuery: queryMock }));
vi.mock("$lib/hooks", () => ({
  useFeatureFlag: () => ({ flagValue: false }),
  useOrgPermissions: () => ({ hasRole: () => false }),
}));

afterEach(cleanup);

test("preloads circle banners without sidebar context and follows circle changes", async () => {
  const query = $state({
    current: [
      { id: "membership-1", team: { image: "banners/product.png", slug: "product" } },
      { id: "membership-2", team: { image: null, slug: "design" } },
      { id: "membership-3", team: null },
    ],
  });
  queryMock.mockReturnValue(query);
  const view = render(AppPrefetches);
  const links = document.head.querySelectorAll('link[as="image"]');
  const picture = buildBannerPictureSources({ image: "banners/product.png" });

  expect(links).toHaveLength(2);
  expect(links[0]?.getAttribute("rel")).toBe("preload");
  expect(links[0]?.getAttribute("type")).toBe("image/avif");
  expect(links[0]?.getAttribute("imagesrcset")).toBe(picture?.sources[0]?.srcset);
  expect(links[0]?.getAttribute("imagesizes")).toBe(picture?.sizes);
  expect(links[0]?.getAttribute("fetchpriority")).toBe("low");
  expect(links[1]?.getAttribute("href")).toBe("https://avatar.vercel.sh/design");
  expect(view.container.querySelector("img")).toBeNull();

  query.current = [
    { id: "membership-1", team: { image: "banners/replacement.png", slug: "product" } },
  ];
  await tick();
  expect(document.head.querySelectorAll('link[as="image"]')).toHaveLength(1);
  expect(document.head.querySelector('link[as="image"]')?.getAttribute("imagesrcset")).toBe(
    buildBannerPictureSources({ image: "banners/replacement.png" })?.sources[0]?.srcset,
  );

  query.current = [{ id: "membership-2", team: { image: null, slug: "renamed" } }];
  await tick();
  expect(document.head.querySelectorAll('link[as="image"]')).toHaveLength(1);
  expect(document.head.querySelector('link[as="image"]')?.getAttribute("href")).toBe(
    "https://avatar.vercel.sh/renamed",
  );

  view.unmount();
  expect(document.head.querySelectorAll('link[as="image"]')).toHaveLength(0);
});

test.each([undefined, []])(
  "does not preload while the circle list is absent or empty",
  (current) => {
    queryMock.mockReturnValue({ current });
    render(AppPrefetches);

    expect(document.head.querySelectorAll('link[as="image"]')).toHaveLength(0);
  },
);

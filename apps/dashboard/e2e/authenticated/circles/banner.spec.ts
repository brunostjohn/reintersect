import { expect } from "@playwright/test";
import { makeCircle, test, uploadCircleBannerFromSettings } from "$e2e/fixtures";

test.describe("Circle banner", () => {
  test("admin can update a circle banner from settings", async ({ adminPage }) => {
    const { name, slug, deleteCircle } = await makeCircle({ page: adminPage });

    await uploadCircleBannerFromSettings({ page: adminPage, name, slug });

    const bannerImg = adminPage.locator("#team-wrapper img").first();
    await expect(bannerImg).toHaveAttribute("src", /\/asset\/banner\//);
    await expect(bannerImg).toBeVisible();

    await expect
      .poll(() =>
        bannerImg.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0),
      )
      .toBe(true);

    await adminPage.setViewportSize({ width: 639, height: 900 });
    await expect(bannerImg).toHaveCSS("object-fit", "cover");
    await adminPage.setViewportSize({ width: 1440, height: 900 });

    await deleteCircle();
  });

  test("circle banner src changes after uploading a second time", async ({ adminPage }) => {
    const { name, slug, deleteCircle } = await makeCircle({ page: adminPage });

    await uploadCircleBannerFromSettings({ page: adminPage, name, slug });

    const bannerImg = adminPage.locator("#team-wrapper img").first();
    await expect(bannerImg).toBeVisible();
    await expect(bannerImg).toHaveAttribute("src", /\/asset\/banner\//);
    const firstSrc = await bannerImg.getAttribute("src");
    expect(firstSrc).toBeTruthy();

    await uploadCircleBannerFromSettings({ page: adminPage, name, slug });
    await expect(bannerImg).toBeVisible();
    await expect.poll(() => bannerImg.getAttribute("src")).not.toBe(firstSrc);
    await expect(bannerImg).toHaveAttribute("src", /\/asset\/banner\//);

    await deleteCircle();
  });
});

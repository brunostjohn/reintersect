import type { Locator } from "@playwright/test";
import { expect } from "@playwright/test";
import { makeCircle, test, uploadCircleBannerFromSettings } from "$e2e/fixtures";

const expectAspectRatio = async (locator: Locator, aspectRatio: number) => {
  await expect(locator).toBeVisible();
  await expect
    .poll(async () => {
      const bounds = await locator.boundingBox();
      if (!bounds?.height) return 0;

      return bounds.width / bounds.height;
    })
    .toBeCloseTo(aspectRatio, 1);
};

test.describe("Circle banner", () => {
  test("settings preview matches the responsive circle banner aspect ratios", async ({
    adminPage,
  }) => {
    const { slug, deleteCircle } = await makeCircle({ page: adminPage });

    await adminPage.setViewportSize({ width: 1440, height: 900 });
    await adminPage.goto(`/settings/circle/${slug}/general`, { waitUntil: "load" });
    await expect(adminPage).toHaveURL(`/settings/circle/${slug}/general`);

    const bannerPreview = adminPage.getByRole("img", { name: "Circle banner" });
    await expectAspectRatio(bannerPreview, 44 / 9);
    await expect(adminPage.getByText("Recommended size: 1760 × 360 px (44:9).")).toBeVisible();

    await adminPage.setViewportSize({ width: 390, height: 844 });
    await expectAspectRatio(bannerPreview, 3 / 1);

    await deleteCircle();
  });

  test("admin can update a circle banner from settings", async ({ adminPage }) => {
    const { name, slug, deleteCircle } = await makeCircle({ page: adminPage });

    await adminPage.goto(`/settings/circle/${slug}/general`, { waitUntil: "load" });
    const settingsBanner = adminPage.getByRole("img", { name: "Circle banner" });
    const initialSettingsBannerSrc = await settingsBanner.getAttribute("src");

    await uploadCircleBannerFromSettings({ page: adminPage, name, slug });
    await expect.poll(() => settingsBanner.getAttribute("src")).not.toBe(initialSettingsBannerSrc);

    await adminPage.goto(`/circles/${slug}`, { waitUntil: "load" });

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
    await adminPage.goto(`/circles/${slug}`, { waitUntil: "load" });

    const bannerImg = adminPage.locator("#team-wrapper img").first();
    await expect(bannerImg).toBeVisible();
    await expect(bannerImg).toHaveAttribute("src", /\/asset\/banner\//);
    const firstSrc = await bannerImg.getAttribute("src");
    expect(firstSrc).toBeTruthy();

    await uploadCircleBannerFromSettings({ page: adminPage, name, slug });
    await adminPage.goto(`/circles/${slug}`, { waitUntil: "load" });
    await expect(bannerImg).toBeVisible();
    await expect.poll(() => bannerImg.getAttribute("src")).not.toBe(firstSrc);
    await expect(bannerImg).toHaveAttribute("src", /\/asset\/banner\//);

    await deleteCircle();
  });
});

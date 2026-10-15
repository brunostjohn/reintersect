import type { Locator } from "@playwright/test";
import { expect } from "@playwright/test";
import { test as baseTest, createCircle, uploadCircleBannerFromSettings } from "$e2e/fixtures";
import { DESKTOP_CONTEXT_OPTIONS } from "$e2e/fixtures/browserContext";
import { waitForAppStartup } from "$e2e/fixtures/circleSurface";

const test = baseTest.extend({
  adminContext: async ({ browser, workspaceActors }, use) => {
    const context = await browser.newContext({
      ...DESKTOP_CONTEXT_OPTIONS,
      serviceWorkers: "block",
      storageState: workspaceActors.adminStorageState,
    });
    await use(context);
    await context.close();
  },
});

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
    workspaceActors,
  }) => {
    const circle = await createCircle({
      organizationId: workspaceActors.workspace.id,
      ownerMemberId: workspaceActors.admin.memberId,
    });

    await adminPage.setViewportSize({ width: 1440, height: 900 });
    await circle.navigateToSettings({ page: adminPage, section: "general" });

    const bannerPreview = adminPage.getByRole("img", { name: "Circle banner" });
    await expectAspectRatio(bannerPreview, 44 / 9);
    await expect(adminPage.getByText("Recommended size: 1760 × 360 px (44:9).")).toBeVisible();

    await adminPage.setViewportSize({ width: 390, height: 844 });
    await expectAspectRatio(bannerPreview, 3 / 1);

    await circle.deleteCircle();
  });

  test("admin can update a circle banner from settings", async ({ adminPage, workspaceActors }) => {
    const circle = await createCircle({
      kind: "posts",
      organizationId: workspaceActors.workspace.id,
      ownerMemberId: workspaceActors.admin.memberId,
    });

    await circle.navigateToSettings({ page: adminPage, section: "general" });
    const settingsBanner = adminPage.getByRole("img", { name: "Circle banner" });
    const initialSettingsBannerSrc = await settingsBanner.getAttribute("src");

    await uploadCircleBannerFromSettings({ page: adminPage, name: circle.name, slug: circle.slug });
    await expect.poll(() => settingsBanner.getAttribute("src")).not.toBe(initialSettingsBannerSrc);
    await expect(settingsBanner).toHaveAttribute("src", /\?w=2048&f=webp$/);
    const settingsBannerSrc = await settingsBanner.getAttribute("src");
    const settingsBannerSrcset = await settingsBanner.getAttribute("srcset");

    await circle.navigateTo({ page: adminPage });

    const bannerImg = adminPage.locator("#team-wrapper img").first();
    await expect(bannerImg).toHaveAttribute("src", settingsBannerSrc ?? "");
    await expect(bannerImg).toHaveAttribute("srcset", settingsBannerSrcset ?? "");
    await expect(bannerImg).toBeVisible();

    await expect
      .poll(() =>
        bannerImg.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0),
      )
      .toBe(true);

    await adminPage.setViewportSize({ width: 639, height: 900 });
    await expect(bannerImg).toHaveCSS("object-fit", "cover");
    await adminPage.setViewportSize({ width: 1440, height: 900 });

    await adminPage.route("**/asset/banner/**", (route) => route.fulfill({ status: 404 }));
    await circle.navigateToSettings({ page: adminPage, section: "general" });
    const bannerFailure = adminPage.waitForResponse(
      (response) =>
        response.status() === 404 && new URL(response.url()).pathname.startsWith("/asset/banner/"),
    );
    await adminPage.reload({ waitUntil: "load" });
    await waitForAppStartup(adminPage);
    await bannerFailure;
    await expect(adminPage.getByText("No banner image")).toBeVisible();
    await expect(adminPage.getByRole("img", { name: "Circle banner" })).toHaveCount(0);

    await circle.deleteCircle();
  });

  test("circle banner src changes after uploading a second time", async ({
    adminPage,
    workspaceActors,
  }) => {
    const circle = await createCircle({
      kind: "posts",
      organizationId: workspaceActors.workspace.id,
      ownerMemberId: workspaceActors.admin.memberId,
    });

    await uploadCircleBannerFromSettings({ page: adminPage, name: circle.name, slug: circle.slug });
    await circle.navigateTo({ page: adminPage });

    const bannerImg = adminPage.locator("#team-wrapper img").first();
    await expect(bannerImg).toBeVisible();
    await expect(bannerImg).toHaveAttribute("src", /\/asset\/banner\//);
    const firstSrc = await bannerImg.getAttribute("src");
    expect(firstSrc).toBeTruthy();

    await uploadCircleBannerFromSettings({ page: adminPage, name: circle.name, slug: circle.slug });
    await circle.navigateTo({ page: adminPage });
    await expect(bannerImg).toBeVisible();
    await expect.poll(() => bannerImg.getAttribute("src")).not.toBe(firstSrc);
    await expect(bannerImg).toHaveAttribute("src", /\/asset\/banner\//);

    await circle.deleteCircle();
  });
});

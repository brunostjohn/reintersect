import { expect, test } from "@playwright/test";

test.use({ viewport: { width: 390, height: 844 } });

test("email stays visible when the viewport shrinks after first focus", async ({ page }) => {
  await page.goto("/auth");
  const email = page.getByRole("textbox", { name: "Email" });
  await email.focus();

  await page.setViewportSize({ width: 390, height: 320 });

  await expect(email).toBeFocused();
  await expect(async () => {
    const bounds = await email.boundingBox();
    if (!bounds) throw new Error("Input has no visible bounds");
    expect(bounds.y).toBeGreaterThanOrEqual(0);
    expect(bounds.y + bounds.height).toBeLessThanOrEqual(320);
  }).toPass();
});

for (const hasTouch of [false, true]) {
  test.describe(hasTouch ? "touch" : "desktop", () => {
    test.use({ hasTouch });

    test("OTP focus matches the input device and stays visible in a short viewport", async ({
      page,
    }) => {
      await page.route("**/auth/waitlist/add", (route) =>
        route.fulfill({
          json: {
            success: true,
            allowedAccess: true,
            invitationExists: false,
            alreadyOnWaitlist: false,
            domainWorkspace: null,
          },
        }),
      );
      await page.route("**/auth/email-otp/send-verification-otp", (route) =>
        route.fulfill({ json: { success: true } }),
      );
      await page.goto("/auth");
      await page.getByRole("textbox", { name: "Email" }).fill("keyboard@example.com");
      await page.getByRole("button", { name: "Continue", exact: true }).click();

      await expect(page).toHaveURL(/\/auth\/otp$/u);
      const otp = page.locator("[data-pin-input-input]");
      if (hasTouch) {
        await expect(otp).toBeVisible();
        await page.evaluate(
          () =>
            new Promise<void>((resolve) => {
              requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
            }),
        );
        await expect(otp).not.toBeFocused();
        await expect(otp).not.toHaveAttribute("autofocus");
        await otp.tap();
      }
      await expect(otp).toBeFocused();

      await page.setViewportSize({ width: 390, height: 260 });

      await expect(otp).toBeFocused();
      await expect(async () => {
        const bounds = await otp.boundingBox();
        if (!bounds) throw new Error("Input has no visible bounds");
        expect(bounds.y).toBeGreaterThanOrEqual(0);
        expect(bounds.y + bounds.height).toBeLessThanOrEqual(260);
      }).toPass();
    });
  });
}

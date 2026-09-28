import { expect } from "@playwright/test";
import { seededTest as test } from "$e2e/fixtures";
import { createAuthenticatedSession } from "$e2e/fixtures/authSession";
import { DESKTOP_CONTEXT_OPTIONS } from "$e2e/fixtures/browserContext";
import { SHARED_CIRCLE_URL } from "./helpers";

const REINTERSECT_ORG_ID = "cmanzrqqm0000slrsjhj9jy3h";

test.describe("seeded provider gate", () => {
  test("credential-less circle grantee reads but cannot reply", async ({ browser, playwright }) => {
    const session = await createAuthenticatedSession({
      apiRequest: playwright.request,
      email: "austin@reintersect.com",
      expectedOrganizationId: REINTERSECT_ORG_ID,
    });
    const context = await browser.newContext({
      ...DESKTOP_CONTEXT_OPTIONS,
      storageState: session.storageState,
    });
    const page = await context.newPage();

    await page.goto(SHARED_CIRCLE_URL, { waitUntil: "load" });
    await expect(page.locator("[data-permalink-ring]").first()).toBeVisible({ timeout: 15_000 });

    const gate = page.getByTestId("no-model-provider");
    await expect(gate).toBeVisible({ timeout: 15_000 });
    await expect(gate).toContainText("You can read this shared conversation");
    await expect(gate.getByRole("button", { name: "Connect a provider" })).toBeVisible();

    await expect(page.getByRole("button", { name: "Send message", exact: true })).toHaveCount(0);

    await context.close();
    await session.requestContext.dispose();
  });
});

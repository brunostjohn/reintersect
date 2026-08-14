import { expect } from "@playwright/test";
import { test } from "$e2e/fixtures";

test("opens the composer from the app shortcut launch url", async ({ adminPage }) => {
  test.setTimeout(60_000);

  await adminPage.goto("/?compose=true", { waitUntil: "load" });

  await expect(adminPage.getByRole("dialog")).toBeVisible({ timeout: 30_000 });
  await expect(adminPage).toHaveURL("/");
});

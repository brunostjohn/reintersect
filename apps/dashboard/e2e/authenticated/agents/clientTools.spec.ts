import { expect } from "@playwright/test";
import { seededTest as test } from "$e2e/fixtures";
import { AGENT_PENDING_CHOICE_URL, AGENT_PENDING_CONNECT_URL } from "$e2e/fixtures/virtualLists";
import { titlePattern } from "./helpers";

test.describe("pending client tools", () => {
  test("replaces the composer with the multi-choice resolver", async ({ adminPage }) => {
    await adminPage.goto(AGENT_PENDING_CHOICE_URL, { waitUntil: "load" });

    await expect(adminPage).toHaveTitle(titlePattern("Waiting on your answers"), {
      timeout: 30_000,
    });
    await expect(adminPage.getByText("Before I start, two quick questions.").first()).toBeVisible();

    const resolver = adminPage.locator("svelte=ClientToolResolver");
    await expect(resolver).toBeVisible();
    await expect(adminPage.getByRole("button", { name: "Send message" })).toHaveCount(0);

    await expect(resolver.getByText("Which inbox should I summarise?")).toBeVisible();
    await expect(resolver.getByText("1 of 2")).toBeVisible();

    const workReply = resolver.getByRole("button", {
      name: /The shared account the team reads every morning/,
    });
    await expect(workReply).toBeVisible();
    await expect(workReply).toContainText("Recommended");
    await expect(
      resolver.getByRole("button", { name: /Your own mail, mostly newsletters/ }),
    ).toBeVisible();
    await expect(
      resolver.getByRole("button", { name: /One combined digest, roughly twice as long/ }),
    ).toBeVisible();

    const freeText = resolver.getByPlaceholder("Answer in your own words…");
    await expect(freeText).toBeVisible();
    await expect(resolver.getByRole("button", { name: "Skip", exact: true })).toBeVisible();

    await freeText.click();
    await freeText.pressSequentially("Summarise the shared inbox only");
    await expect(resolver.getByRole("button", { name: "Next", exact: true })).toBeVisible();

    await freeText.fill("");
    await expect(resolver.getByRole("button", { name: "Skip", exact: true })).toBeVisible();
  });

  test("shows the create-connection card instead of the composer", async ({ adminContext }) => {
    await adminContext.route("**/rpc/connections", (route) => route.abort());
    const page = await adminContext.newPage();

    try {
      await page.goto(AGENT_PENDING_CONNECT_URL, { waitUntil: "load" });

      await expect(page).toHaveTitle(titlePattern("Waiting on a connection"), { timeout: 30_000 });
      await expect(
        page.getByText("Linear is not connected yet, so I need your sign-in first.").first(),
      ).toBeVisible();

      const resolver = page.locator("svelte=ClientToolResolver");
      await expect(resolver).toBeVisible();
      await expect(page.getByRole("button", { name: "Send message" })).toHaveCount(0);

      await expect(resolver.getByText(/Reintersect Agent would like to use/).first()).toBeVisible();
      await expect(
        resolver.getByText("To read the issues assigned to you this sprint."),
      ).toBeVisible();
      await expect(resolver.getByRole("button", { name: "Sign in", exact: true })).toBeVisible();
      await expect(resolver.getByRole("button", { name: "Cancel" })).toBeVisible();
    } finally {
      await page.close();
    }
  });
});

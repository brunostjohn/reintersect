import { expect } from "@playwright/test";
import { shortId, test, waitForPeopleSidebar } from "$e2e/fixtures";

test.describe("Navigation", () => {
  test("mobile sidebar leaves a conversation on the first tap", async ({
    adminPage,
    workspaceActors,
  }) => {
    await adminPage.goto("/", { waitUntil: "load" });
    await waitForPeopleSidebar(adminPage);
    await adminPage
      .getByTestId("personButton")
      .filter({ hasText: workspaceActors.user.firstName })
      .click();
    await adminPage.setViewportSize({ width: 393, height: 780 });
    await expect(
      adminPage.getByTestId("mobile-app-header").getByText(workspaceActors.user.firstName),
    ).toBeVisible();

    await adminPage.getByRole("button", { name: "Toggle Sidebar" }).click();
    await adminPage.getByRole("link", { name: "Home", exact: true }).click();

    await expect(adminPage).toHaveURL("/");
    await expect(adminPage.locator("svelte=MessageDisplay")).toHaveCount(0);
    await expect(adminPage.getByRole("button", { name: "Unread" })).toBeVisible();
    await expect(
      adminPage.getByTestId("mobile-app-header").getByText(workspaceActors.user.firstName),
    ).toHaveCount(0);
  });

  test("sidebar navigation shows conversation partners", async ({ adminPage, workspaceActors }) => {
    await adminPage.goto("/", { waitUntil: "load" });
    await waitForPeopleSidebar(adminPage);

    await expect(
      adminPage.getByTestId("personButton").filter({ hasText: workspaceActors.user.firstName }),
    ).toBeVisible();
  });

  test("sidebar navigation opens a conversation when clicking a person", async ({
    adminPage,
    workspaceActors,
  }) => {
    await adminPage.goto("/", { waitUntil: "load" });
    await waitForPeopleSidebar(adminPage);

    await adminPage
      .getByTestId("personButton")
      .filter({ hasText: workspaceActors.user.firstName })
      .click();
    await expect(adminPage).toHaveURL(/\/people\/.+/);

    await expect(
      adminPage.locator("svelte=MessagePartner").getByText(workspaceActors.user.firstName),
    ).toBeVisible();
  });

  test("DMs offer a return to latest after scrolling up", async ({
    adminPage,
    workspaceActors,
  }) => {
    await adminPage.setViewportSize({ width: 393, height: 780 });
    await adminPage.goto(`/people/${workspaceActors.user.memberId}`, { waitUntil: "load" });

    const content = `${shortId()} ${"A long message that fills the conversation. ".repeat(80)}`;
    const editor = adminPage.getByRole("group", { name: "Message composer" }).getByRole("textbox");
    await editor.click();
    await editor.fill(content);
    await adminPage.getByTestId("sendMessageButton").click();
    await expect(adminPage.getByText(content, { exact: true })).toBeVisible();

    const viewport = adminPage.getByTestId("dm-message-scroll");
    const returnToLatest = adminPage.locator('button[aria-label="Scroll to latest"]');
    await expect(returnToLatest).toHaveAttribute("aria-hidden", "true");
    await expect
      .poll(() =>
        viewport.evaluate(
          (element) => element.scrollHeight - element.scrollTop - element.clientHeight,
        ),
      )
      .toBeLessThan(5);

    const viewportBox = await viewport.boundingBox();
    if (viewportBox === null) throw new Error("DM viewport is not visible");
    await adminPage.mouse.move(viewportBox.x + viewportBox.width / 2, viewportBox.y + 80);
    await adminPage.mouse.wheel(0, -1200);
    await expect(returnToLatest).not.toHaveAttribute("aria-hidden", "true");

    await viewport.evaluate((element) => {
      const button = element.parentElement?.querySelector<HTMLButtonElement>(
        'button[aria-label="Scroll to latest"]',
      );
      if (!button) throw new Error("Return to latest button is missing");
      button.addEventListener(
        "click",
        () => {
          setTimeout(() => {
            element.dataset.overflowOnReturn = getComputedStyle(element).overflowY;
          });
        },
        { once: true },
      );
    });
    await returnToLatest.click();
    await expect(viewport).toHaveAttribute("data-overflow-on-return", "hidden");
    await expect(returnToLatest).toHaveAttribute("aria-hidden", "true");
    await expect
      .poll(
        () =>
          viewport.evaluate(
            (element) => element.scrollHeight - element.scrollTop - element.clientHeight,
          ),
        { intervals: [250, 250] },
      )
      .toBeLessThan(5);

    await expect
      .poll(() => viewport.evaluate((element) => element.style.overflowY))
      .not.toBe("hidden");
    await adminPage.mouse.move(viewportBox.x + viewportBox.width / 2, viewportBox.y + 80);
    await adminPage.mouse.wheel(0, -1200);
    await expect(returnToLatest).not.toHaveAttribute("aria-hidden", "true");
  });

  test("wheel input over the DM return button scrolls the conversation", async ({
    adminPage,
    workspaceActors,
  }) => {
    await adminPage.setViewportSize({ width: 1024, height: 600 });
    await adminPage.goto(`/people/${workspaceActors.user.memberId}`, { waitUntil: "load" });

    const content = `${shortId()} ${"A long message that fills the conversation. ".repeat(80)}`;
    const editor = adminPage.getByRole("group", { name: "Message composer" }).getByRole("textbox");
    await editor.click();
    await editor.fill(content);
    await adminPage.getByTestId("sendMessageButton").click();
    await expect(adminPage.getByText(content, { exact: true })).toBeVisible();

    const viewport = adminPage.getByTestId("dm-message-scroll");
    const returnToLatest = adminPage.locator('button[aria-label="Scroll to latest"]');
    await expect
      .poll(() =>
        viewport.evaluate(
          (element) => element.scrollHeight - element.scrollTop - element.clientHeight,
        ),
      )
      .toBeLessThan(5);
    const viewportBox = await viewport.boundingBox();
    if (viewportBox === null) throw new Error("DM viewport is not visible");
    await adminPage.mouse.move(viewportBox.x + viewportBox.width / 2, viewportBox.y + 80);
    await adminPage.mouse.wheel(0, -400);
    await expect(returnToLatest).not.toHaveAttribute("aria-hidden", "true");

    const buttonBox = await returnToLatest.boundingBox();
    if (buttonBox === null) throw new Error("Return to latest button is not visible");

    const previousScrollTop = await viewport.evaluate((element) => element.scrollTop);
    await adminPage.mouse.move(
      buttonBox.x + buttonBox.width / 2,
      buttonBox.y + buttonBox.height / 2,
    );
    await adminPage.mouse.wheel(0, -100);
    await expect
      .poll(() => viewport.evaluate((element) => element.scrollTop))
      .toBeLessThan(previousScrollTop - 5);
  });

  test("invalid person ID shows not found state", async ({ adminPage }) => {
    await adminPage.goto("/people/nonexistent-id", { waitUntil: "load" });

    await expect(
      adminPage.getByText(/This person does not exist or has been deleted/).first(),
    ).toBeVisible();
  });
});

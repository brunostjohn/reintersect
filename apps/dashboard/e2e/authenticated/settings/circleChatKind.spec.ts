import type { Page } from "@playwright/test";
import type { TeamKind } from "@reintersect/database/generatedClient";
import { expect } from "@playwright/test";
import { awaitServerMutations, getCircleKind, type TestCircle } from "$e2e/fixtures";
import { circleChatTest as test } from "$e2e/fixtures/circleChat";
import { circleChatShell } from "$e2e/fixtures/circleSurface";

const CONFIRM_ACTIONS: Record<TeamKind, string> = {
  chat: "Switch to chat",
  posts: "Switch to conversations only",
};

const kindChoice = (page: Page, kind: TeamKind) => page.locator(`#circle-kind-${kind}`);

interface SwitchCircleKindOptions {
  page: Page;
  circle: TestCircle;
  kind: TeamKind;
}

const switchCircleKind = async ({ page, circle, kind }: SwitchCircleKindOptions) => {
  await circle.navigateToSettings({ page, section: "general" });

  const choice = kindChoice(page, kind);
  await expect(choice).toHaveAttribute("aria-checked", "false");
  await choice.click();

  const dialog = page.getByRole("alertdialog");
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText(circle.name);
  await dialog.getByRole("button", { name: CONFIRM_ACTIONS[kind], exact: true }).click();
  await expect(dialog).toBeHidden();

  await expect(choice).toHaveAttribute("aria-checked", "true");
  await awaitServerMutations(page);
  await expect.poll(() => getCircleKind(circle.id)).toBe(kind);
};

test.describe("Circle settings: how this circle works", () => {
  test("an owner switches a chat circle to conversations only and back", async ({
    adminPage,
    chatCircle,
  }) => {
    await switchCircleKind({ page: adminPage, circle: chatCircle, kind: "posts" });

    await chatCircle.navigateTo({ page: adminPage });
    await expect(adminPage.locator("#team-wrapper")).toBeVisible();
    await expect(adminPage.locator("[data-circle-chat-shell]")).toHaveCount(0);

    await switchCircleKind({ page: adminPage, circle: chatCircle, kind: "chat" });

    await chatCircle.navigateTo({ page: adminPage });
    await expect(circleChatShell(adminPage, "chat")).toBeVisible();
    await expect(adminPage.locator("#team-wrapper")).toHaveCount(0);
  });

  test("cancelling the confirmation keeps the circle as chat", async ({
    adminPage,
    chatCircle,
  }) => {
    await chatCircle.navigateToSettings({ page: adminPage, section: "general" });

    await kindChoice(adminPage, "posts").click();

    const dialog = adminPage.getByRole("alertdialog");
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
    await expect(dialog).toBeHidden();

    await expect(kindChoice(adminPage, "chat")).toHaveAttribute("aria-checked", "true");
    await expect(kindChoice(adminPage, "posts")).toHaveAttribute("aria-checked", "false");
    expect(await getCircleKind(chatCircle.id)).toBe("chat");
  });
});

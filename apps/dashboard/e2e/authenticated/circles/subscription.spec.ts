import type { Page } from "@playwright/test";
import type { TeamNotificationMode } from "@reintersect/database";
import { expect } from "@playwright/test";
import {
  createCircle,
  isolatedTest,
  setCircleNotificationMode,
  type TestCircle,
} from "$e2e/fixtures";

interface NotificationModeFixtures {
  circle: TestCircle;
}

const test = isolatedTest.extend<NotificationModeFixtures>({
  circle: async ({ workspaceActors }, use) => {
    const circle = await createCircle({
      kind: "posts",
      members: [{ memberId: workspaceActors.user.memberId }],
      organizationId: workspaceActors.workspace.id,
      ownerMemberId: workspaceActors.admin.memberId,
    });
    await use(circle);
    await circle.deleteCircle();
  },
});

const notificationModeLabel = {
  all: "All activity",
  relevant: "Relevant activity",
} as const satisfies Record<TeamNotificationMode, string>;

interface OpenNotificationSettingsOptions {
  page: Page;
}

const openNotificationSettings = async ({ page }: OpenNotificationSettingsOptions) => {
  await page.getByRole("button", { name: "Notification settings" }).click();
  await expect(page.getByRole("menuitemradio", { name: /^All activity/ })).toBeVisible();
};

test.describe("Circle notification modes", () => {
  test("preserves an existing relevant activity setting", async ({ circle, userPage }) => {
    await circle.navigateTo({ page: userPage });
    await openNotificationSettings({ page: userPage });

    await expect(
      userPage.getByRole("menuitemradio", {
        name: new RegExp(`^${notificationModeLabel.relevant}`),
      }),
    ).toHaveAttribute("aria-checked", "true");
    await expect(
      userPage.getByRole("menuitemradio", {
        name: new RegExp(`^${notificationModeLabel.all}`),
      }),
    ).toHaveAttribute("aria-checked", "false");
  });

  test("persists all and relevant activity choices", async ({ circle, userPage }) => {
    await circle.navigateTo({ page: userPage });
    await setCircleNotificationMode({
      kind: circle.kind,
      mode: "all",
      page: userPage,
      slug: circle.slug,
    });

    await userPage.reload({ waitUntil: "load" });
    await openNotificationSettings({ page: userPage });
    await expect(
      userPage.getByRole("menuitemradio", {
        name: new RegExp(`^${notificationModeLabel.all}`),
      }),
    ).toHaveAttribute("aria-checked", "true");

    await userPage.keyboard.press("Escape");
    await setCircleNotificationMode({
      kind: circle.kind,
      mode: "relevant",
      page: userPage,
      slug: circle.slug,
    });

    await userPage.reload({ waitUntil: "load" });
    await openNotificationSettings({ page: userPage });
    await expect(
      userPage.getByRole("menuitemradio", {
        name: new RegExp(`^${notificationModeLabel.relevant}`),
      }),
    ).toHaveAttribute("aria-checked", "true");
  });
});

test("mobile notification mute choices stay inside the viewport", async ({ circle, userPage }) => {
  await userPage.setViewportSize({ width: 390, height: 844 });
  await circle.navigateTo({ page: userPage });
  await userPage.getByRole("button", { name: "Notification settings" }).click();
  const settings = userPage.getByRole("dialog", { name: "Notification settings", exact: true });
  await expect(settings).toBeVisible();
  await settings.getByRole("button", { name: "Mute", exact: true }).click();
  const mute = userPage.getByRole("dialog", { name: "Mute", exact: true });
  await expect(mute).toBeVisible();
  await expect(mute.getByRole("button", { name: "For 1 hour", exact: true })).toBeInViewport({
    ratio: 1,
  });
  await expect(
    mute.getByRole("button", { name: "Until I turn it back on", exact: true }),
  ).toBeInViewport({ ratio: 1 });
});

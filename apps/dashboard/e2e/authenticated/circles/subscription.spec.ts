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
  await page.getByRole("button", { name: "Circle notification settings" }).click();
  await expect(page.getByText("Choose what should notify you here.")).toBeVisible();
};

test.describe("Circle notification modes", () => {
  test("defaults to relevant activity", async ({ circle, userPage }) => {
    await circle.navigateTo({ page: userPage });
    await openNotificationSettings({ page: userPage });

    await expect(
      userPage.getByRole("radio", { name: notificationModeLabel.relevant }),
    ).toBeChecked();
    await expect(
      userPage.getByRole("radio", { name: notificationModeLabel.all }),
    ).not.toBeChecked();
  });

  test("persists all and relevant activity choices", async ({ circle, userPage }) => {
    await circle.navigateTo({ page: userPage });
    await setCircleNotificationMode({ mode: "all", page: userPage, slug: circle.slug });

    await userPage.reload({ waitUntil: "load" });
    await openNotificationSettings({ page: userPage });
    await expect(userPage.getByRole("radio", { name: notificationModeLabel.all })).toBeChecked();

    await userPage.keyboard.press("Escape");
    await setCircleNotificationMode({ mode: "relevant", page: userPage, slug: circle.slug });

    await userPage.reload({ waitUntil: "load" });
    await openNotificationSettings({ page: userPage });
    await expect(
      userPage.getByRole("radio", { name: notificationModeLabel.relevant }),
    ).toBeChecked();
  });
});

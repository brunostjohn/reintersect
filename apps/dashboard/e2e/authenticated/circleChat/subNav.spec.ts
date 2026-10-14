import { expect } from "@playwright/test";
import { waitForCircleSidebarItem } from "$e2e/fixtures";
import { circleChatViewUrl, circleChatTest as test } from "$e2e/fixtures/circleChat";
import {
  circleSidebarRow,
  circleSubNav,
  circleSubNavLink,
  openCircleSubNav,
} from "$e2e/fixtures/circleChatViews";
import { type CircleChatView, circleChatShell } from "$e2e/fixtures/circleSurface";

const SUB_NAV_ORDER: ReadonlyArray<CircleChatView> = [
  "conversations",
  "board",
  "table",
  "files",
  "chat",
];

test.describe("Circle chat sidebar", () => {
  test("a chat circle expands into its views and each one navigates", async ({
    adminHomePage,
    chatCircle,
  }) => {
    await waitForCircleSidebarItem(adminHomePage, chatCircle.name);

    const circleRow = circleSidebarRow(adminHomePage, chatCircle.id);

    await expect(circleSubNav(circleRow)).toHaveCount(0);
    await openCircleSubNav(circleRow);

    for (const view of SUB_NAV_ORDER) {
      const link = circleSubNavLink(circleRow, view);

      await link.click();
      await expect(adminHomePage).toHaveURL(circleChatViewUrl(chatCircle, view));
      await expect(circleChatShell(adminHomePage, view)).toBeVisible({ timeout: 30_000 });
      await expect(link).toHaveAttribute("aria-current", "page");
    }
  });
});

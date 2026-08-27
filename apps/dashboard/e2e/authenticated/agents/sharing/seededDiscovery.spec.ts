import { expect } from "@playwright/test";
import { seededTest as test } from "$e2e/fixtures";
import {
  conversationListRow,
  filterSegment,
  SHARED_ACTIVE_ID,
  SHARED_CIRCLE_ID,
  SHARED_CIRCLE_URL,
  SHARED_INVITE_ID,
  sidebarConversationItem,
} from "./helpers";

test.describe("seeded sharing discovery", () => {
  test("owner filters shared segments and sees avatar stacks", async ({ adminPage }) => {
    await adminPage.goto("/agents/all", { waitUntil: "load" });
    await expect(filterSegment(adminPage, /^Shared by me/)).toBeVisible({ timeout: 15_000 });

    await filterSegment(adminPage, /^Shared by me/).click();
    await expect(adminPage).toHaveURL(/filter=sharedByMe/);
    await expect(filterSegment(adminPage, /^Shared by me/)).toHaveAttribute("aria-pressed", "true");

    const activeRow = conversationListRow(adminPage, SHARED_ACTIVE_ID);
    const circleRow = conversationListRow(adminPage, SHARED_CIRCLE_ID);
    await expect(activeRow).toBeVisible({ timeout: 15_000 });
    await expect(circleRow).toBeVisible();
    await expect(conversationListRow(adminPage, SHARED_INVITE_ID)).toHaveCount(0);

    await expect(activeRow.getByRole("img", { name: "Shared with 1 participant" })).toBeVisible();
    await expect(circleRow.getByRole("img", { name: "Shared with 1 participant" })).toBeVisible();

    await adminPage.goto("/agents/all?filter=sharedWithMe", { waitUntil: "load" });
    await expect(filterSegment(adminPage, /^Shared with me/)).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(conversationListRow(adminPage, SHARED_INVITE_ID)).toBeVisible({
      timeout: 15_000,
    });
    await expect(conversationListRow(adminPage, SHARED_ACTIVE_ID)).toHaveCount(0);

    await expect(sidebarConversationItem(adminPage, SHARED_INVITE_ID)).toHaveCount(0);
  });

  test("grantee discovery respects circle scope and participation", async ({ userPage }) => {
    await userPage.goto("/agents/all?filter=sharedWithMe", { waitUntil: "load" });
    await expect(conversationListRow(userPage, SHARED_ACTIVE_ID)).toBeVisible({
      timeout: 15_000,
    });
    await expect(conversationListRow(userPage, SHARED_CIRCLE_ID)).toHaveCount(0);

    await filterSegment(userPage, /^Shared by me/).click();
    await expect(conversationListRow(userPage, SHARED_INVITE_ID)).toBeVisible({
      timeout: 15_000,
    });

    await expect(sidebarConversationItem(userPage, SHARED_ACTIVE_ID)).toBeVisible();

    await userPage.goto(SHARED_CIRCLE_URL, { waitUntil: "load" });
    await expect(userPage.getByTestId("agentConversationNotFound")).toBeVisible({
      timeout: 15_000,
    });
  });
});

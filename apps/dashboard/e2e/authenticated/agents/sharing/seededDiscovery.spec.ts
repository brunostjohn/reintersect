import { expect } from "@playwright/test";
import { seededTest as test } from "$e2e/fixtures";
import {
  agentFilterTrigger,
  chooseAgentFilter,
  conversationListRow,
  SHARED_ACTIVE_ID,
  SHARED_CIRCLE_ID,
  SHARED_CIRCLE_URL,
  SHARED_INVITE_ID,
  sidebarConversationItem,
} from "./helpers";

test.describe("seeded sharing discovery", () => {
  test("owner filters shared segments and sees avatar stacks", async ({ adminPage }) => {
    await adminPage.goto("/agents/all", { waitUntil: "load" });
    await expect(agentFilterTrigger(adminPage)).toBeVisible({ timeout: 15_000 });

    await chooseAgentFilter(adminPage, /^Shared by me/);
    await expect(adminPage).toHaveURL(/filter=sharedByMe/);
    await expect(agentFilterTrigger(adminPage)).toHaveAccessibleName("Filter: Shared by me");

    const activeRow = conversationListRow(adminPage, SHARED_ACTIVE_ID);
    const circleRow = conversationListRow(adminPage, SHARED_CIRCLE_ID);
    await expect(activeRow).toBeVisible({ timeout: 15_000 });
    await expect(circleRow).toBeVisible();
    await expect(conversationListRow(adminPage, SHARED_INVITE_ID)).toHaveCount(0);

    await expect(activeRow.getByRole("img", { name: "Shared with 1 participant" })).toBeVisible();
    await expect(circleRow.getByRole("img", { name: "Shared with 1 participant" })).toBeVisible();

    await adminPage.goto("/agents/all?filter=sharedWithMe", { waitUntil: "load" });
    await expect(agentFilterTrigger(adminPage)).toHaveAccessibleName("Filter: Shared with me");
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

    await chooseAgentFilter(userPage, /^Shared by me/);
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

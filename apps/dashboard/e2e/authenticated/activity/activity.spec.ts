import type { Page } from "@playwright/test";
import type { ActivityReason, ActivityTier } from "@reintersect/effect/schema";
import { expect } from "@playwright/test";
import { shortId } from "$e2e/fixtures";
import {
  activityList,
  activityLive,
  activityRow,
  activityTab,
  createActivityItem,
  openActivity,
  sidebarActivityBadge,
} from "$e2e/fixtures/activity";
import { type ChatConversation, createChatConversation } from "$e2e/fixtures/circleChatSeed";
import { conversationPane } from "$e2e/fixtures/circleSurface";
import { testUserCircleTest } from "$e2e/fixtures/identity";

type ActivityItem = Awaited<ReturnType<typeof createActivityItem>>;

interface ItemSeed {
  conversation: ChatConversation;
  reason: ActivityReason;
  tier: ActivityTier;
  agoMs: number;
}

interface SeededActivity {
  older: ActivityItem;
  newer: ActivityItem;
  worth: ActivityItem;
  olderConversation: ChatConversation;
  worthConversation: ChatConversation;
}

const test = testUserCircleTest.extend<{ seeded: SeededActivity }>({
  seeded: async ({ testUser, testUserCircle, workspaceActors }, use) => {
    const authorMemberId = workspaceActors.admin.memberId;
    const conversationIn = (title: string) =>
      createChatConversation({ authorMemberId, circle: testUserCircle, title });
    const olderConversation = await conversationIn(`Offsite budget ${shortId()}`);
    const newerConversation = await conversationIn(`Pricing page copy ${shortId()}`);
    const worthConversation = await conversationIn(`Launch checklist ${shortId()}`);
    const now = Date.now();
    const itemFor = ({ conversation, reason, tier, agoMs }: ItemSeed) =>
      createActivityItem({
        memberId: testUser.memberId,
        reason,
        subjectId: conversation.id,
        subjectKind: "conversation",
        circleId: testUserCircle.id,
        postId: conversation.id,
        reasonActorMemberId: authorMemberId,
        reasonAt: new Date(now - agoMs),
        tier,
        title: conversation.title,
      });
    const older = await itemFor({
      conversation: olderConversation,
      reason: "waitingOnYou",
      tier: "needsYou",
      agoMs: 60_000,
    });
    const newer = await itemFor({
      conversation: newerConversation,
      reason: "waitingOnYou",
      tier: "needsYou",
      agoMs: 1000,
    });
    const worth = await itemFor({
      conversation: worthConversation,
      reason: "inConversation",
      tier: "worthKnowing",
      agoMs: 1000,
    });

    await use({ older, newer, worth, olderConversation, worthConversation });
    await Promise.all([older.deleteItem(), newer.deleteItem(), worth.deleteItem()]);
  },
});

const doneButton = (page: Page) =>
  page.locator("[data-activity-mode]").getByRole("button", { name: "Done", exact: true });

const undoLine = (page: Page, title: string) => page.getByRole("status").filter({ hasText: title });

test.describe("Activity", () => {
  test("opening a Needs you item shows the conversation, and Done comes back with Undo", async ({
    seeded,
    testUserPage,
  }) => {
    const { older, newer, olderConversation } = seeded;

    await testUserPage.emulateMedia({ reducedMotion: "reduce" });
    await openActivity({ page: testUserPage });

    await expect(activityTab(testUserPage, "needsYou")).toHaveAttribute("aria-selected", "true");
    await expect(sidebarActivityBadge(testUserPage)).toHaveText("2");
    await expect(activityRow(testUserPage, newer.id)).toBeVisible();
    await expect(activityRow(testUserPage, older.id)).toBeVisible();
    await expect(activityRow(testUserPage, seeded.worth.id)).toHaveCount(0);

    await activityRow(testUserPage, older.id).click();

    await expect(activityRow(testUserPage, older.id)).toHaveAttribute("aria-current", "true");
    await expect(testUserPage).toHaveURL((url) => url.searchParams.get("item") === older.id);
    await expect(
      activityLive(testUserPage, "conversation").locator(
        conversationPane(testUserPage, olderConversation.id),
      ),
    ).toBeVisible({ timeout: 30_000 });

    await doneButton(testUserPage).click();

    await expect(activityRow(testUserPage, older.id)).toHaveCount(0);
    await expect(undoLine(testUserPage, olderConversation.title)).toContainText("Done");
    await expect(sidebarActivityBadge(testUserPage)).toHaveText("1");
    await expect
      .poll(async () => (await older.getState()).state, {
        message: "Done marks the item done on the server",
      })
      .toBe("done");

    await undoLine(testUserPage, olderConversation.title)
      .getByRole("button", { name: "Undo", exact: true })
      .click();

    await expect(activityRow(testUserPage, older.id)).toBeVisible();
    await expect(sidebarActivityBadge(testUserPage)).toHaveText("2");
    await expect
      .poll(async () => older.getState(), { message: "Undo puts the item back on the server" })
      .toMatchObject({ state: expect.stringMatching(/^(new|seen)$/), doneAt: null });
  });

  test("Worth knowing is its own tab, and an item on screen for a second counts as seen", async ({
    seeded,
    testUserPage,
  }) => {
    const { worth, worthConversation } = seeded;

    await testUserPage.emulateMedia({ reducedMotion: "reduce" });
    await openActivity({ page: testUserPage });
    await activityTab(testUserPage, "worthKnowing").click();

    await expect(activityTab(testUserPage, "worthKnowing")).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(testUserPage).toHaveURL((url) => url.searchParams.get("tab") === "worthKnowing");
    await expect(activityList(testUserPage, "worthKnowing")).toBeVisible();
    await expect(activityRow(testUserPage, worth.id)).toBeVisible();
    await expect(activityRow(testUserPage, seeded.older.id)).toHaveCount(0);
    await expect(
      activityLive(testUserPage, "conversation").locator(
        conversationPane(testUserPage, worthConversation.id),
      ),
    ).toBeVisible({ timeout: 30_000 });

    await expect
      .poll(async () => (await worth.getState()).state, {
        message: "a Worth knowing item open for a second is marked seen",
      })
      .toBe("seen");
    await expect(activityRow(testUserPage, worth.id)).toBeVisible();
  });
});

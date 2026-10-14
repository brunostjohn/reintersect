import { expect } from "@playwright/test";
import { PrismaService } from "@reintersect/database";
import { Effect } from "effect";
import { shortId } from "$e2e/fixtures";
import { activityLive, activityRow, createActivityItem } from "$e2e/fixtures/activity";
import { createChatConversation } from "$e2e/fixtures/circleChatSeed";
import { conversationPane } from "$e2e/fixtures/circleSurface";
import { TestRuntime } from "$e2e/fixtures/db";
import {
  createMemberBrief,
  homeBrief,
  homeLine,
  homeLineText,
  homeSince,
  openHome,
} from "$e2e/fixtures/home";
import { testUserCircleTest } from "$e2e/fixtures/identity";

const caughtUpAtOf = (memberId: string) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const state = yield* db.memberActivityState.findUniqueOrThrow({
      where: { memberId },
      select: { caughtUpAt: true },
    });

    return state.caughtUpAt?.getTime() ?? null;
  }).pipe(TestRuntime.runPromise);

interface SeededBrief {
  pricingTitle: string;
  pricingId: string;
  pricingLineId: string;
  launchLineId: string;
  pricingLine: string;
  launchLine: string;
  windowEndedAt: number;
}

const test = testUserCircleTest.extend<{ brief: SeededBrief }>({
  brief: async ({ testUser, testUserCircle, workspaceActors }, use) => {
    const authorMemberId = workspaceActors.admin.memberId;
    const pricing = await createChatConversation({
      authorMemberId,
      circle: testUserCircle,
      title: `Pricing page copy ${shortId()}`,
    });
    const launch = await createChatConversation({
      authorMemberId,
      circle: testUserCircle,
      title: `Launch date ${shortId()}`,
    });
    const pricingLine = `Pricing page copy moved to Doing ${shortId()}`;
    const launchLine = `Bruno decided the launch date ${shortId()}`;
    const seeded = await createMemberBrief({
      memberId: testUser.memberId,
      lines: [
        { text: pricingLine, section: "moved", subjectId: pricing.id, circleId: testUserCircle.id },
        { text: launchLine, section: "decided", subjectId: launch.id, circleId: testUserCircle.id },
      ],
    });
    const [pricingLineId, launchLineId] = seeded.lineIds;

    if (pricingLineId === undefined || launchLineId === undefined) {
      throw new Error("Expected two seeded brief lines");
    }

    await use({
      pricingTitle: pricing.title,
      pricingId: pricing.id,
      pricingLineId,
      launchLineId,
      pricingLine,
      launchLine,
      windowEndedAt: seeded.windowEndedAt.getTime(),
    });
    await seeded.deleteBrief();
  },
});

test.describe("Home away brief", () => {
  test("the brief shows its lines, and a line opens the matching Activity item", async ({
    brief,
    testUser,
    testUserCircle,
    testUserPage,
    workspaceActors,
  }) => {
    const item = await createActivityItem({
      memberId: testUser.memberId,
      reason: "inConversation",
      subjectId: brief.pricingId,
      subjectKind: "conversation",
      circleId: testUserCircle.id,
      postId: brief.pricingId,
      reasonActorMemberId: workspaceActors.admin.memberId,
      title: brief.pricingTitle,
    });

    await testUserPage.emulateMedia({ reducedMotion: "reduce" });
    await openHome(testUserPage);

    const card = testUserPage.getByRole("region", { name: "While you were away", exact: true });
    await expect(card).toBeVisible();
    await expect(homeBrief(testUserPage)).toHaveAttribute("data-home-brief", "ready");
    await expect(homeLine(testUserPage, brief.pricingLineId)).toContainText(brief.pricingLine);
    await expect(homeLine(testUserPage, brief.launchLineId)).toContainText(brief.launchLine);

    await homeLineText(homeLine(testUserPage, brief.pricingLineId))
      .getByRole("link", { name: brief.pricingLine })
      .click();

    await expect(testUserPage).toHaveURL(
      (url) => url.pathname === "/activity" && url.searchParams.get("item") === item.id,
    );
    await expect(activityRow(testUserPage, item.id)).toHaveAttribute("aria-current", "true");
    await expect(
      activityLive(testUserPage, "conversation").locator(
        conversationPane(testUserPage, brief.pricingId),
      ),
    ).toBeVisible();

    await item.deleteItem();
  });

  test("Mark as caught up clears the brief and it stays cleared after a reload", async ({
    brief,
    testUser,
    testUserPage,
  }) => {
    await openHome(testUserPage);
    await expect(homeBrief(testUserPage)).toHaveAttribute("data-home-brief", "ready");

    await testUserPage.getByRole("button", { name: "Mark as caught up", exact: true }).click();

    await expect(homeBrief(testUserPage)).toHaveCount(0);
    await expect(homeSince(testUserPage)).toBeVisible();
    await expect
      .poll(() => caughtUpAtOf(testUser.memberId), {
        message: "Mark as caught up stores the time on the member's Home state",
      })
      .toBeGreaterThanOrEqual(brief.windowEndedAt);

    await openHome(testUserPage);
    await expect(homeSince(testUserPage)).toBeVisible();
    await expect(homeBrief(testUserPage)).toHaveCount(0);
  });
});

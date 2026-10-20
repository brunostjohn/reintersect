import type { WorkspaceActors } from "$e2e/fixtures/workspaceActors";
import { expect, mergeTests } from "@playwright/test";
import {
  awaitServerMutations,
  createCircle,
  shortId,
  type TestCircle,
  waitForCircleSidebar,
} from "$e2e/fixtures";
import {
  chatComposer,
  circleChatTest,
  openCircleChat,
  sendChatMessage,
  streamMessage,
} from "$e2e/fixtures/circleChat";
import { circleSubNav } from "$e2e/fixtures/circleChatViews";
import { setCircleMembership } from "$e2e/fixtures/circleMembershipSeed";
import { waitForAppStartup } from "$e2e/fixtures/circleSurface";
import {
  circlePeekHint,
  sidebarCircleButton,
  sidebarCircleJoinButton,
  sidebarCircleRow,
} from "$e2e/fixtures/circlesAll";
import { freshWorkspaceTest, getCircleMembershipState } from "$e2e/fixtures/peopleAll";

const SURFACE_TIMEOUT_MS = 30_000;

const createPeekedCircle = async (actors: WorkspaceActors) => {
  const circle = await createCircle({
    members: [{ memberId: actors.user.memberId }],
    name: `Podcast ${shortId()}`,
    organizationId: actors.workspace.id,
    ownerMemberId: actors.admin.memberId,
    visibility: "public",
  });

  await setCircleMembership({ circle, memberId: actors.user.memberId, joinedAt: null });

  return circle;
};

const test = mergeTests(circleChatTest, freshWorkspaceTest).extend<{
  peekedCircle: TestCircle;
  freshPeekedCircle: TestCircle;
}>({
  peekedCircle: async ({ cleanupAfterPages, workspaceActors }, use) => {
    const circle = await createPeekedCircle(workspaceActors);

    cleanupAfterPages.push(circle.deleteCircle);
    await use(circle);
  },
  freshPeekedCircle: async ({ cleanupAfterPages, freshActors }, use) => {
    const circle = await createPeekedCircle(freshActors);

    cleanupAfterPages.push(circle.deleteCircle);
    await use(circle);
  },
});

test.describe("Peeking at a public circle", () => {
  test("sending a message in a peeked circle joins it", async ({
    userPage,
    peekedCircle,
    workspaceActors,
  }) => {
    const text = `Count me in for the next episode ${shortId()}`;
    const hint = circlePeekHint(userPage);
    const membership = { circle: peekedCircle, memberId: workspaceActors.user.memberId };

    await openCircleChat({ page: userPage, circle: peekedCircle });
    await expect(hint).toHaveText(`Sending a message here adds you to ${peekedCircle.name}.`);
    expect(await getCircleMembershipState(membership)).toMatchObject({ joined: false });

    await sendChatMessage({ composer: chatComposer(userPage), text });
    await expect(streamMessage(userPage, text)).toBeVisible();
    await expect(hint).toHaveCount(0);

    await awaitServerMutations(userPage);
    await expect.poll(() => getCircleMembershipState(membership)).toMatchObject({ joined: true });
  });

  test("someone who joined nothing gets Join beside an open circle in the sidebar", async ({
    freshActors,
    freshUserPage: page,
    freshPeekedCircle,
  }) => {
    const row = sidebarCircleRow(page, freshPeekedCircle.id);
    const join = sidebarCircleJoinButton(row);
    const membership = { circle: freshPeekedCircle, memberId: freshActors.user.memberId };

    await page.goto("/", { waitUntil: "load" });
    await waitForCircleSidebar(page);
    await waitForAppStartup(page);

    await expect(sidebarCircleButton(row)).toBeVisible({ timeout: SURFACE_TIMEOUT_MS });
    await expect(join).toHaveAccessibleName(`Join ${freshPeekedCircle.name}`);
    await expect(sidebarCircleButton(row)).not.toHaveAttribute("aria-expanded");
    await expect(circleSubNav(row)).toHaveCount(0);

    await join.click();

    await expect(join).toHaveCount(0);
    await expect(sidebarCircleButton(row)).toHaveAttribute("aria-expanded", "false");
    await expect(circleSubNav(row)).toHaveCount(0);

    await awaitServerMutations(page);
    await expect.poll(() => getCircleMembershipState(membership)).toMatchObject({ joined: true });

    await sidebarCircleButton(row).click();
    await expect(page).toHaveURL(freshPeekedCircle.url);
    await expect(sidebarCircleButton(row)).toHaveAttribute("aria-expanded", "true");
    await expect(circleSubNav(row)).toBeVisible();
  });
});

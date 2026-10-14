import type { Page } from "@playwright/test";
import { expect } from "@playwright/test";
import {
  awaitServerMutations,
  createCircle,
  createPost,
  makeComment,
  type TestCircle,
  type TestPost,
} from "$e2e/fixtures";
import { circleChatOffTest } from "$e2e/fixtures/circleChat";
import { getPostReplies } from "$e2e/fixtures/circleChatSeed";

interface SwitchedOffFixtures {
  circle: TestCircle;
  post: TestPost;
  secondContextPage: Page;
}

const test = circleChatOffTest.extend<SwitchedOffFixtures>({
  circle: async ({ workspaceActors }, use) => {
    const circle = await createCircle({
      members: [{ memberId: workspaceActors.user.memberId }],
      organizationId: workspaceActors.workspace.id,
      ownerMemberId: workspaceActors.admin.memberId,
    });
    await use(circle);
    await circle.deleteCircle();
  },
  post: async ({ circle, workspaceActors }, use) => {
    await use(await createPost({ authorMemberId: workspaceActors.admin.memberId, circle }));
  },
  secondContextPage: async ({ browser, circleChatOff, workspaceActors }, use) => {
    const context = await circleChatOff.newContext(browser, {
      storageState: workspaceActors.userStorageState,
    });
    await use(await context.newPage());
    await context.close();
  },
});

test.describe("Circle chat switched off for a workspace", () => {
  test("a chat-kind circle shows the legacy page and a reply stays out of the chat stream", async ({
    adminPage,
    circle,
    post,
  }) => {
    await circle.navigateTo({ page: adminPage });
    await expect(adminPage.locator("#team-wrapper")).toBeVisible();
    await expect(adminPage.locator("[data-circle-chat-shell]")).toHaveCount(0);

    await post.navigateTo({ page: adminPage });
    await makeComment({ page: adminPage });
    await awaitServerMutations(adminPage);

    expect(await getPostReplies(post.id)).toMatchObject([{ streamEntry: null }]);
  });

  test("a context opened through the switch shows the legacy page too", async ({
    circle,
    secondContextPage,
  }) => {
    await circle.navigateTo({ page: secondContextPage });

    await expect(secondContextPage.locator("#team-wrapper")).toBeVisible();
    await expect(secondContextPage.locator("[data-circle-chat-shell]")).toHaveCount(0);
  });
});

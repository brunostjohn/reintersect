import { expect } from "@playwright/test";
import {
  awaitServerMutations,
  createCircle,
  createPost,
  isolatedTest,
  shortId,
  type TestCircle,
} from "$e2e/fixtures";
import { cleanupAgentMemory, seedAgentMemory } from "$e2e/fixtures/agentMemory";

interface CatchUpFixtures {
  circle: TestCircle;
}

const test = isolatedTest.extend<CatchUpFixtures>({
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

test.describe("Circle catch-up", () => {
  test("stays away on a first visit and carries the newest decision into the next one", async ({
    circle,
    userPage,
    workspaceActors,
  }) => {
    const suffix = shortId();
    const decision = `Ship the settings rewrite before the mobile shell ${suffix}`;
    const seededMemories: string[] = [];
    const strip = userPage.getByTestId("circleCatchUp");

    const post = await createPost({ authorMemberId: workspaceActors.admin.memberId, circle });

    try {
      await circle.navigateTo({ page: userPage });

      await expect(userPage.getByTestId("circleComposerButton")).toBeVisible({ timeout: 30_000 });
      await expect(strip).toHaveCount(0);
      await awaitServerMutations(userPage);

      seededMemories.push(
        await seedAgentMemory({
          organizationId: workspaceActors.workspace.id,
          scopeKind: "circle",
          teamId: circle.id,
          kind: "decision",
          text: decision,
          provenance: { postId: post.id },
        }),
      );

      await userPage.goto(circle.url, { waitUntil: "load" });

      await expect(strip).toBeVisible({ timeout: 30_000 });
      await expect(strip.getByRole("heading", { name: "Since you last looked" })).toBeVisible();
      await expect(strip.getByText("Settled")).toBeVisible();
      await expect(strip.getByRole("link", { name: new RegExp(decision) })).toBeVisible();
    } finally {
      await cleanupAgentMemory(seededMemories);
    }
  });
});

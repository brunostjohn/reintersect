import { expect, type Page } from "@playwright/test";
import {
  awaitServerMutations,
  createCircle,
  createPost,
  isolatedTest,
  setTestMemberSetupChecklistCompleted,
  type TestCircle,
  type TestPost,
} from "$e2e/fixtures";
import { homeRoot } from "$e2e/fixtures/home";
import { collectFailures } from "$e2e/fixtures/virtualLists";

interface LoadingFixtures {
  circle: TestCircle;
  post: TestPost;
}

interface QueryView {
  queryName?: string;
  view: { details?: { type: string }; refCount: number };
}

type AuditWindow = Window & {
  __REINTERSECT_E2E_SERVER_MUTATIONS__?: { __views: Map<string, QueryView> };
  __firstReplyIdentity?: { text: string; skeletons: number };
};

const test = isolatedTest.extend<LoadingFixtures>({
  circle: async ({ workspaceActors }, use) => {
    const circle = await createCircle({
      kind: "posts",
      organizationId: workspaceActors.workspace.id,
      ownerMemberId: workspaceActors.admin.memberId,
      members: [{ memberId: workspaceActors.user.memberId }],
    });
    await use(circle);
    await circle.deleteCircle();
  },
  post: async ({ circle, workspaceActors }, use) => {
    await use(
      await createPost({
        authorMemberId: workspaceActors.admin.memberId,
        circle,
        title: "Loading readiness",
        content: "A conversation with no replies from the current member.",
      }),
    );
  },
});

const queryNames = (page: Page) =>
  page.evaluate(() => {
    const zero = (window as AuditWindow).__REINTERSECT_E2E_SERVER_MUTATIONS__;
    if (!zero) throw new Error("Missing E2E Zero control");
    return [...zero.__views.values()].map(({ queryName }) => queryName);
  });

test("renders the first optimistic reply with the current member identity", async ({
  userPage,
  post,
  workspaceActors,
}, testInfo) => {
  const failures = collectFailures(userPage);
  await post.navigateTo({ page: userPage });
  await expect(userPage.getByTestId("app-startup")).toHaveCount(0);
  const text = "The first optimistic reply already has its author.";
  await userPage.evaluate((content) => {
    const observer = new MutationObserver(() => {
      const row = [...document.querySelectorAll('[id^="reply-"]')].find((element) =>
        element.textContent?.includes(content),
      );
      if (!row) return;
      (window as AuditWindow).__firstReplyIdentity = {
        text: row.textContent ?? "",
        skeletons: row.querySelectorAll(".shimmer-block").length,
      };
      observer.disconnect();
    });
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });
  }, text);
  const composer = userPage.getByTestId("post-floating-composer");
  await composer.getByRole("textbox").fill(text);
  await composer.getByTestId("sendReplyButton").click();
  await expect
    .poll(() => userPage.evaluate(() => (window as AuditWindow).__firstReplyIdentity))
    .toEqual({
      text: expect.stringContaining(workspaceActors.user.expectName),
      skeletons: 0,
    });
  await awaitServerMutations(userPage);
  await userPage.screenshot({
    path: testInfo.outputPath("post-ready.png"),
    animations: "disabled",
  });
  expect(failures).toEqual([]);
});

test("opens cold circle settings with lightweight circle data", async ({
  adminPage,
  circle,
}, testInfo) => {
  const failures = collectFailures(adminPage);
  await adminPage.goto(`/settings/circle/${circle.slug}/general`);
  await adminPage.waitForFunction(() => {
    const views = (window as AuditWindow).__REINTERSECT_E2E_SERVER_MUTATIONS__?.__views;
    return (
      views &&
      ["circles.findBySlug", "circles.meMember"].every((name) =>
        [...views.values()].some(
          ({ queryName, view }) => queryName === name && view.details?.type === "complete",
        ),
      )
    );
  });
  await expect(adminPage.getByRole("heading", { name: "General", exact: true })).toBeVisible();
  await expect(adminPage.getByTestId("app-startup")).toHaveCount(0);
  const names = await queryNames(adminPage);
  expect(names).toContain("circles.findBySlug");
  expect(names).toContain("circles.meMember");
  expect(names).not.toContain("circles.thisCircle");
  await expect(adminPage.locator("#main-content .shimmer-block")).toHaveCount(0);
  await adminPage.screenshot({
    path: testInfo.outputPath("settings-ready.png"),
    animations: "disabled",
  });
  await adminPage.setViewportSize({ width: 390, height: 844 });
  await expect(adminPage.getByRole("heading", { name: "General", exact: true })).toBeVisible();
  await adminPage.screenshot({
    path: testInfo.outputPath("settings-mobile-ready.png"),
    animations: "disabled",
  });
  expect(failures).toEqual([]);
});

test("keeps completed checklist proof queries dormant on a fresh home load", async ({
  userPage,
  workspaceActors,
}) => {
  const { memberId } = workspaceActors.user;
  await setTestMemberSetupChecklistCompleted(memberId, new Date());
  try {
    await userPage.goto("/");
    await userPage.waitForFunction(() => {
      const views = (window as AuditWindow).__REINTERSECT_E2E_SERVER_MUTATIONS__?.__views;
      return (
        views &&
        [...views.values()].some(
          ({ queryName, view }) =>
            queryName === "people.meMember" && view.details?.type === "complete",
        )
      );
    });
    await expect(userPage.getByTestId("app-startup")).toHaveCount(0, { timeout: 5000 });
    const names = await queryNames(userPage);
    expect(names).not.toContain("posts.authoredInGeneralByMe");
    expect(names).not.toContain("replies.authoredInGeneralByMe");
    expect(names).not.toContain("decisions.resolvedByMe");
  } finally {
    await setTestMemberSetupChecklistCompleted(memberId, null);
  }
});

test("reveals home while the setup connections query is still pending", async ({
  userPage,
  circle,
}) => {
  const connectionsStarted = Promise.withResolvers<void>();
  const releaseConnections = Promise.withResolvers<void>();
  await userPage.route("**/rpc/connections", async (route) => {
    connectionsStarted.resolve();
    await releaseConnections.promise;
    await route.continue();
  });

  try {
    await userPage.goto("/");
    await connectionsStarted.promise;
    await expect(userPage.getByTestId("app-startup")).toHaveCount(0, { timeout: 5000 });
    await expect(
      userPage.getByRole("link", { name: circle.name, exact: false }).first(),
    ).toBeVisible();
    await expect(homeRoot(userPage)).toHaveAttribute("data-home-v2", "ready", {
      timeout: 30_000,
    });
    await expect(userPage.getByTestId("homeSetup")).toHaveCount(0);
  } finally {
    releaseConnections.resolve();
    await userPage.unrouteAll({ behavior: "wait" });
  }
});

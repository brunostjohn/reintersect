import type { Page } from "@playwright/test";
import { expect } from "@playwright/test";
import {
  awaitServerMutations,
  createAppStreamViaApi,
  createCircle,
  createCommentThread,
  createPost,
  deleteCurrentPost,
  isolatedTest,
  makeComment,
  postAppStreamEvent,
  shortId,
  type TestCircle,
} from "$e2e/fixtures";

interface AppStreamFixtures {
  circle: TestCircle;
}

const test = isolatedTest.extend<AppStreamFixtures>({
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

const SERVER_TIMEOUT = { timeout: 15_000 };
const SYNC_TIMEOUT = { timeout: 30_000 };

const conversationLink = (page: Page, title: string) =>
  page.getByRole("link").filter({ hasText: title });

const appCard = conversationLink;

const feedPost = conversationLink;

const streamChip = (page: Page, name: string) =>
  page.getByRole("button", { name: new RegExp(`${name}(?! options)`) });

const allChip = (page: Page) => page.getByRole("button", { name: "All", exact: true });

const appConversationNotice = (page: Page, streamName: string) =>
  page.getByText(
    `Only people subscribed to ${streamName} are notified about this. Everyone in the circle can see it.`,
  );

interface OpenAppsOptions {
  circle: TestCircle;
  page: Page;
}

const openApps = async ({ circle, page }: OpenAppsOptions) => {
  await page.goto(`/circles/${circle.slug}/app-streams`, { waitUntil: "load" });
  await expect(allChip(page)).toBeVisible(SYNC_TIMEOUT);
};

interface OpenConversationOptions {
  circle: TestCircle;
  conversationId: string;
  page: Page;
  title: string;
}

const openConversation = async ({
  circle,
  conversationId,
  page,
  title,
}: OpenConversationOptions) => {
  await page.goto(`/circles/${circle.slug}/conversation/${conversationId}`, { waitUntil: "load" });
  await expect(page.getByTestId("postTitle").getByText(title)).toBeVisible(SYNC_TIMEOUT);
};

interface ToggleSubscriptionOptions {
  page: Page;
  streamName: string;
}

const toggleSubscription = async ({ page, streamName }: ToggleSubscriptionOptions) => {
  await page.getByRole("button", { name: `${streamName} options` }).click();
  await page.getByRole("menuitemcheckbox", { name: "Subscribed", exact: true }).click();
  await page.keyboard.press("Escape");
};

test.describe("App streams in a circle", () => {
  test("shows the apps row and keeps app conversations out of the feed", async ({
    adminPage,
    circle,
    request,
    userPage,
    workspaceActors,
  }) => {
    const anchor = await createPost({ authorMemberId: workspaceActors.admin.memberId, circle });
    const appStreamsRow = userPage.getByRole("link", { name: /^App streams(,|$)/ });

    await circle.navigateTo({ page: userPage });
    await expect(feedPost(userPage, anchor.title)).toBeVisible(SYNC_TIMEOUT);
    await expect(appStreamsRow).toHaveCount(0);

    const streamName = `Deploys ${shortId()}`;
    const titles = [`Deploy finished ${shortId()}`, `Deploy failed ${shortId()}`];
    const stream = await createAppStreamViaApi({
      name: streamName,
      page: adminPage,
      slug: circle.slug,
    });

    for (const title of titles) {
      await postAppStreamEvent({ body: `Details for ${title}`, request, title, url: stream.url });
    }

    const row = userPage.getByRole("link", { name: "App streams, 2 new" });
    await expect(row).toBeVisible(SYNC_TIMEOUT);
    await expect(row).toContainText("App streams");
    await expect(row).toContainText("2 new");

    await row.click();
    await expect(userPage).toHaveURL(`/circles/${circle.slug}/app-streams`);
    for (const title of titles) {
      await expect(appCard(userPage, title)).toHaveCount(1, SYNC_TIMEOUT);
    }

    await circle.navigateTo({ page: userPage });
    await expect(feedPost(userPage, anchor.title)).toBeVisible(SYNC_TIMEOUT);
    for (const title of titles) {
      await expect(feedPost(userPage, title)).toHaveCount(0);
    }

    await awaitServerMutations(userPage);
  });

  test("visiting Apps clears the new count on the circle row", async ({
    adminPage,
    circle,
    request,
    userPage,
    workspaceActors,
  }) => {
    const anchor = await createPost({ authorMemberId: workspaceActors.admin.memberId, circle });
    const titles = [`Payout sent ${shortId()}`, `Payout failed ${shortId()}`];
    const stream = await createAppStreamViaApi({
      name: `Payments ${shortId()}`,
      page: adminPage,
      slug: circle.slug,
    });

    for (const title of titles) {
      await postAppStreamEvent({ body: `Details for ${title}`, request, title, url: stream.url });
    }

    await circle.navigateTo({ page: userPage });
    const row = userPage.getByRole("link", { name: /^App streams(,|$)/ });
    await expect(row).toHaveAccessibleName("App streams, 2 new", SYNC_TIMEOUT);

    await row.click();
    await expect(userPage).toHaveURL(`/circles/${circle.slug}/app-streams`);
    for (const title of titles) {
      await expect(appCard(userPage, title)).toHaveCount(1, SYNC_TIMEOUT);
    }
    await awaitServerMutations(userPage);

    await circle.navigateTo({ page: userPage });
    await expect(feedPost(userPage, anchor.title)).toBeVisible(SYNC_TIMEOUT);
    await expect(row).toHaveAccessibleName("App streams", SYNC_TIMEOUT);
    await expect(row).not.toContainText("new");

    await awaitServerMutations(userPage);
  });

  test("filters conversations by stream chip", async ({ adminPage, circle, request, userPage }) => {
    const names = [`Builds ${shortId()}`, `Alerts ${shortId()}`];
    const [firstStream, secondStream] = await Promise.all(
      names.map((name) => createAppStreamViaApi({ name, page: adminPage, slug: circle.slug })),
    );
    const firstTitle = `Build passed ${shortId()}`;
    const secondTitle = `Alert fired ${shortId()}`;
    await postAppStreamEvent({ body: "Green", request, title: firstTitle, url: firstStream.url });
    await postAppStreamEvent({ body: "Paged", request, title: secondTitle, url: secondStream.url });

    await openApps({ circle, page: userPage });
    await expect(appCard(userPage, firstTitle)).toHaveCount(1, SYNC_TIMEOUT);
    await expect(appCard(userPage, secondTitle)).toHaveCount(1, SYNC_TIMEOUT);

    await streamChip(userPage, names[1]).click();
    await expect(userPage).toHaveURL(new RegExp(`[?&]stream=${secondStream.id}`));
    await expect(streamChip(userPage, names[1])).toHaveAttribute("aria-pressed", "true");
    await expect(allChip(userPage)).toHaveAttribute("aria-pressed", "false");
    await expect(appCard(userPage, secondTitle)).toHaveCount(1, SYNC_TIMEOUT);
    await expect(appCard(userPage, firstTitle)).toHaveCount(0);

    await allChip(userPage).click();
    await expect(userPage).not.toHaveURL(/[?&]stream=/);
    await expect(allChip(userPage)).toHaveAttribute("aria-pressed", "true");
    await expect(appCard(userPage, firstTitle)).toHaveCount(1, SYNC_TIMEOUT);
    await expect(appCard(userPage, secondTitle)).toHaveCount(1, SYNC_TIMEOUT);

    await awaitServerMutations(userPage);
  });

  test("unsubscribing hides a stream until Show all", async ({
    adminPage,
    circle,
    request,
    userPage,
  }) => {
    const mutedName = `Nightly ${shortId()}`;
    const keptName = `Releases ${shortId()}`;
    const [mutedStream, keptStream] = await Promise.all(
      [mutedName, keptName].map((name) =>
        createAppStreamViaApi({ name, page: adminPage, slug: circle.slug }),
      ),
    );
    const mutedTitle = `Nightly run ${shortId()}`;
    const keptTitle = `Release cut ${shortId()}`;
    await postAppStreamEvent({ body: "Ran", request, title: mutedTitle, url: mutedStream.url });
    await postAppStreamEvent({ body: "Cut", request, title: keptTitle, url: keptStream.url });

    await openApps({ circle, page: userPage });
    await expect(appCard(userPage, mutedTitle)).toHaveCount(1, SYNC_TIMEOUT);

    await toggleSubscription({ page: userPage, streamName: mutedName });
    await expect(streamChip(userPage, mutedName).getByLabel("Unsubscribed")).toBeVisible();
    await awaitServerMutations(userPage);

    await userPage.reload({ waitUntil: "load" });
    await expect(allChip(userPage)).toHaveAttribute("aria-pressed", "true", SYNC_TIMEOUT);
    await expect(streamChip(userPage, mutedName).getByLabel("Unsubscribed")).toBeVisible(
      SYNC_TIMEOUT,
    );
    await expect(appCard(userPage, keptTitle)).toHaveCount(1, SYNC_TIMEOUT);
    await expect(appCard(userPage, mutedTitle)).toHaveCount(0);

    await userPage.getByRole("button", { name: "Show all", exact: true }).click();
    await expect(
      userPage.getByRole("button", { name: "Subscribed only", exact: true }),
    ).toBeVisible();
    await expect(appCard(userPage, mutedTitle)).toHaveCount(1, SYNC_TIMEOUT);
    await expect(appCard(userPage, keptTitle)).toHaveCount(1);

    await toggleSubscription({ page: userPage, streamName: mutedName });
    await expect(streamChip(userPage, mutedName).getByLabel("Unsubscribed")).toHaveCount(0);

    await awaitServerMutations(userPage);
  });

  test("moving an app conversation into the circle with the button", async ({
    adminPage,
    circle,
    request,
    userPage,
  }) => {
    const streamName = `Incidents ${shortId()}`;
    const title = `Checkout latency ${shortId()}`;
    const stream = await createAppStreamViaApi({
      name: streamName,
      page: adminPage,
      slug: circle.slug,
    });
    const event = await postAppStreamEvent({
      body: "p95 over budget",
      request,
      title,
      url: stream.url,
    });

    await openApps({ circle, page: userPage });
    const card = appCard(userPage, title);
    await expect(card).toHaveCount(1, SYNC_TIMEOUT);
    await card.getByText(title).hover();
    await card.getByRole("button", { name: "Move to circle" }).click();
    await expect(card.getByText("Moved to circle", { exact: true })).toBeVisible();
    await awaitServerMutations(userPage);

    await circle.navigateTo({ page: userPage });
    const promoted = feedPost(userPage, title);
    await expect(promoted).toBeVisible(SYNC_TIMEOUT);
    await expect(promoted.getByText("App", { exact: true })).toBeVisible();

    await openConversation({
      circle,
      conversationId: event.conversation_id,
      page: userPage,
      title,
    });
    await expect(appConversationNotice(userPage, streamName)).toHaveCount(0);

    await awaitServerMutations(userPage);
  });

  test("replying moves an app conversation into the circle", async ({
    adminPage,
    circle,
    request,
    userPage,
  }) => {
    const streamName = `Support ${shortId()}`;
    const title = `Refund request ${shortId()}`;
    const stream = await createAppStreamViaApi({
      name: streamName,
      page: adminPage,
      slug: circle.slug,
    });
    const event = await postAppStreamEvent({
      body: "Customer asks",
      request,
      title,
      url: stream.url,
    });

    await openConversation({
      circle,
      conversationId: event.conversation_id,
      page: userPage,
      title,
    });
    await expect(appConversationNotice(userPage, streamName)).toBeVisible();

    await makeComment({ page: userPage });
    await expect(appConversationNotice(userPage, streamName)).toHaveCount(0, SERVER_TIMEOUT);
    await awaitServerMutations(userPage);

    await circle.navigateTo({ page: userPage });
    await expect(feedPost(userPage, title)).toBeVisible(SYNC_TIMEOUT);

    await awaitServerMutations(userPage);
  });

  test("events sharing a thread key collapse into one card", async ({
    adminPage,
    circle,
    request,
    userPage,
  }) => {
    const title = `Deploy main ${shortId()}`;
    const threadKey = `deploy-${shortId()}`;
    const stream = await createAppStreamViaApi({
      name: `Pipelines ${shortId()}`,
      page: adminPage,
      slug: circle.slug,
    });
    const first = await postAppStreamEvent({
      body: "Deploy started",
      request,
      threadKey,
      title,
      url: stream.url,
    });
    const second = await postAppStreamEvent({
      body: "Deploy finished",
      request,
      threadKey,
      url: stream.url,
    });
    expect(first.created).toBe(true);
    expect(second.created).toBe(false);
    expect(second.conversation_id).toBe(first.conversation_id);

    await openApps({ circle, page: userPage });
    const card = appCard(userPage, title);
    await expect(card).toHaveCount(1, SYNC_TIMEOUT);
    await expect(card.getByText("1 update", { exact: true })).toBeVisible(SYNC_TIMEOUT);

    await awaitServerMutations(userPage);
  });

  test("circle admins delete a member's reply and conversation", async ({
    adminPage,
    circle,
    workspaceActors,
  }) => {
    const post = await createPost({ authorMemberId: workspaceActors.user.memberId, circle });
    const { rootReply } = await createCommentThread({
      authorMemberId: workspaceActors.user.memberId,
      post,
    });

    await post.navigateTo({ page: adminPage });
    const reply = adminPage.locator(`#reply-${rootReply.id}`);
    await expect(reply).toBeVisible(SYNC_TIMEOUT);
    await reply.hover();
    await reply.getByTestId("replyMoreOptions").click();
    await adminPage.getByRole("menuitem", { name: "Delete reply", exact: true }).click();
    await adminPage
      .getByRole("alertdialog")
      .getByRole("button", { name: "Delete reply", exact: true })
      .click();
    await expect(reply).toHaveCount(0);
    await awaitServerMutations(adminPage);

    await deleteCurrentPost({ circle: circle.slug, page: adminPage, title: post.title });

    await awaitServerMutations(adminPage);
  });
});

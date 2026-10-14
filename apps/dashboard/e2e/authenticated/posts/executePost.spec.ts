import { expect, type Locator, type Page } from "@playwright/test";
import { messageRows, stopGeneratingButton } from "$e2e/authenticated/agents/helpers";
import {
  awaitServerMutations,
  connectFixtureModelAuth,
  countConversationUserMessages,
  createCircle,
  createCommentThread,
  createPost,
  disconnectFixtureModelAuth,
  getCircleShareGrants,
  getConversationAgent,
  getConversationDeletedAt,
  getConversationGenerationState,
  getExecuteSystemEventData,
  isolatedTest,
  shortId,
  type TestCircle,
  type TestPost,
  waitForGenerationSettled,
} from "$e2e/fixtures";

const test = isolatedTest.extend<{ circle: TestCircle; post: TestPost }>({
  circle: async ({ workspaceActors }, use) => {
    const circle = await createCircle({
      kind: "posts",
      organizationId: workspaceActors.workspace.id,
      ownerMemberId: workspaceActors.admin.memberId,
      members: [{ memberId: workspaceActors.user.memberId }],
      name: `Execute ${shortId()}`,
    });

    await use(circle);
    await circle.deleteCircle();
  },
  post: async ({ circle, workspaceActors }, use) => {
    const post = await createPost({
      authorMemberId: workspaceActors.admin.memberId,
      circle,
      title: `Execute me ${shortId()}`,
      content: "Please file the three follow-ups in Linear and reply with the links.",
    });

    await use(post);
  },
});

const executeButton = (page: Page) =>
  page
    .getByRole("article", { name: "Original post", exact: true })
    .getByTestId("executeConversation");
const executeDialog = (page: Page) =>
  page.getByRole("dialog", { name: "Execute this conversation?" });
const runCards = (page: Page) => page.getByTestId("agentRunCard");
const openRunsBlock = async (page: Page) => {
  const block = page.getByTestId("agentRunsBlock");
  await expect(block).toBeVisible({ timeout: 15_000 });

  if ((await block.getAttribute("data-state")) === "closed") {
    await block.getByRole("button").first().click();
  }

  await expect(runCards(page).first()).toBeVisible();
};
const conversationIdOf = async (card: Locator) => {
  const href = await card.getAttribute("href");
  const id = href?.split("/").at(-1);

  if (!id) throw new Error(`No conversation id on ${href}`);

  return id;
};

const expectTooltip = async (page: Page, trigger: Locator, text: RegExp) => {
  await expect(async () => {
    await page.mouse.move(0, 0);
    await trigger.hover();
    await expect(page.getByText(text)).toBeVisible({ timeout: 1500 });
  }).toPass({ timeout: 15_000 });
};

const dialogModelTrigger = (dialog: Locator) =>
  dialog.getByTestId("executeModelSelector").getByRole("button", { name: /^Model: / });

const pickDialogModel = async (page: Page, dialog: Locator, displayName: string) => {
  const trigger = dialogModelTrigger(dialog);
  await trigger.click();
  await page.getByRole("menuitemradio", { name: displayName }).click();
  await expect(trigger).toContainText(displayName);
};

const pickDialogAgent = async (page: Page, dialog: Locator, name: string) => {
  const trigger = dialog.getByRole("button", { name: /^Agent: / });
  await trigger.click();
  await page.getByRole("menuitemradio", { name, exact: true }).click();
  await expect(page.getByRole("menu")).toHaveCount(0);
  await expect(trigger).toHaveAccessibleName(`Agent: ${name}`);
};

const stopRun = async (page: Page, conversationId: string) => {
  await stopGeneratingButton(page).click();
  await expect
    .poll(async () => (await getConversationGenerationState(conversationId)).ongoingStreamId, {
      timeout: 30_000,
    })
    .toBeNull();
};

test.describe("execute a conversation", () => {
  test("gates Execute until a model provider is connected", async ({
    adminPage,
    circle,
    post,
    workspaceActors,
  }) => {
    const { userId } = workspaceActors.admin;
    await disconnectFixtureModelAuth({ userId });
    await post.navigateTo({ page: adminPage });

    const button = executeButton(adminPage);
    await expect(button).toHaveAttribute("aria-disabled", "true", { timeout: 15_000 });
    await expectTooltip(adminPage, button, /run on your own Claude or ChatGPT plan/);

    await connectFixtureModelAuth({ userId, refreshFailedAt: new Date() });
    await adminPage.reload({ waitUntil: "load" });
    await expect(button).toHaveAttribute("aria-disabled", "true", { timeout: 15_000 });
    await expectTooltip(adminPage, button, /rejected your saved credentials/);

    await connectFixtureModelAuth({ userId });
    await adminPage.reload({ waitUntil: "load" });
    await expect(button).not.toHaveAttribute("aria-disabled", "true", { timeout: 15_000 });

    await button.click();
    const dialog = executeDialog(adminPage);
    await expect(dialog).toBeVisible();
    await expect(
      dialog.getByText(`Everyone in ${circle.emoji} ${circle.name} can follow along and reply.`),
    ).toBeVisible();
  });

  test("runs from the dialog, streams a live line, settles, and skips the dialog with the modifier", async ({
    adminPage,
    circle,
    post,
    workspaceActors,
  }) => {
    await connectFixtureModelAuth({ userId: workspaceActors.admin.userId });
    await post.navigateTo({ page: adminPage });

    await executeButton(adminPage).click();
    const dialog = executeDialog(adminPage);
    await expect(dialog).toBeVisible();
    await pickDialogModel(adminPage, dialog, "Fixture: Slow stream");
    await dialog.getByTestId("executeConversationSubmit").click();

    await expect(dialog).toBeHidden({ timeout: 15_000 });

    const block = adminPage.getByTestId("agentRunsBlock");
    await expect(block).toBeVisible({ timeout: 15_000 });
    const card = runCards(adminPage).first();
    await expect(card).toHaveAttribute("data-run-phase", /queued|running/);
    await expect(card.locator(".shimmer")).toHaveText(
      /Starting|Thinking about|Thought about|Working|Reasoned/,
      { timeout: 30_000 },
    );

    const conversationId = await conversationIdOf(card);
    await expect(adminPage.getByRole("link", { name: "an agent", exact: true })).toHaveAttribute(
      "href",
      `/agents/${conversationId}`,
    );
    await awaitServerMutations(adminPage);
    expect(await getCircleShareGrants(conversationId)).toContain(circle.id);

    await card.click();
    await expect(adminPage).toHaveURL(new RegExp(`/agents/${conversationId}$`));
    await expect(adminPage.getByTestId("startedFromChip")).toBeVisible({ timeout: 15_000 });
    await stopRun(adminPage, conversationId);

    await post.navigateTo({ page: adminPage });
    await openRunsBlock(adminPage);
    const settled = runCards(adminPage).first();
    await expect(settled).toHaveAttribute("data-run-phase", "settled", { timeout: 15_000 });
    await expect(settled).toContainText(/Done/);
    await expect(settled.locator(".shimmer")).toHaveCount(0);

    await executeButton(adminPage).click({ modifiers: ["Alt"] });
    await expect(executeDialog(adminPage)).toHaveCount(0);
    await expect(runCards(adminPage)).toHaveCount(2, { timeout: 15_000 });

    const secondId = await conversationIdOf(runCards(adminPage).first());
    expect(secondId).not.toBe(conversationId);
    await expect(adminPage.getByRole("link", { name: "an agent", exact: true })).toHaveCount(2);
    await awaitServerMutations(adminPage);

    await runCards(adminPage).first().click();
    await expect(adminPage).toHaveURL(new RegExp(`/agents/${secondId}$`));
    await expect(stopGeneratingButton(adminPage)).toBeVisible({ timeout: 30_000 });
    await stopRun(adminPage, secondId);

    await circle.navigateTo({ page: adminPage });
    await expect(adminPage.getByTestId("agentRunsChip").first()).toContainText("2", {
      timeout: 15_000,
    });
    await awaitServerMutations(adminPage);
  });

  test("starts a run from one reply and records which reply it was", async ({
    adminPage,
    post,
    workspaceActors,
  }) => {
    const thread = await createCommentThread({
      authorMemberId: workspaceActors.admin.memberId,
      post,
      rootContent: `Please chase the vendor ${shortId()}`,
    });

    await connectFixtureModelAuth({ userId: workspaceActors.admin.userId });
    await post.navigateTo({ page: adminPage });

    const reply = adminPage.getByText(thread.rootReply.content, { exact: true });
    await expect(reply).toBeVisible({ timeout: 20_000 });
    await reply.click({ button: "right" });
    await adminPage.getByRole("menuitem", { name: "Execute using this reply" }).click();

    const dialog = adminPage.getByRole("dialog", { name: "Execute using this reply?" });
    await expect(dialog).toBeVisible();
    await pickDialogModel(adminPage, dialog, "Fixture: Slow stream");
    await dialog.getByTestId("executeConversationSubmit").click();
    await expect(dialog).toBeHidden({ timeout: 15_000 });

    await openRunsBlock(adminPage);
    const conversationId = await conversationIdOf(runCards(adminPage).first());

    await awaitServerMutations(adminPage);
    expect(await getExecuteSystemEventData(conversationId)).toMatchObject({
      kind: "execute",
      postId: post.id,
      focusReplyId: thread.rootReply.id,
    });

    await runCards(adminPage).first().click();
    await expect(adminPage).toHaveURL(new RegExp(`/agents/${conversationId}$`));
    await expect(stopGeneratingButton(adminPage)).toBeVisible({ timeout: 30_000 });
    await stopRun(adminPage, conversationId);
  });

  test("lets a circle-mate without a provider follow the run", async ({
    adminPage,
    userPage,
    post,
    workspaceActors,
  }) => {
    await connectFixtureModelAuth({ userId: workspaceActors.admin.userId });
    await disconnectFixtureModelAuth({ userId: workspaceActors.user.userId });
    await post.navigateTo({ page: adminPage });

    await executeButton(adminPage).click();
    const dialog = executeDialog(adminPage);
    await pickDialogModel(adminPage, dialog, "Fixture: Echo");
    await dialog.getByTestId("executeConversationSubmit").click();
    await expect(runCards(adminPage).first()).toBeVisible({ timeout: 15_000 });
    const conversationId = await conversationIdOf(runCards(adminPage).first());
    await waitForGenerationSettled(conversationId);

    await awaitServerMutations(adminPage);
    expect(await countConversationUserMessages(conversationId)).toBe(0);

    await post.navigateTo({ page: userPage });
    await openRunsBlock(userPage);
    await expect(executeButton(userPage)).toHaveAttribute("aria-disabled", "true");

    const timelineLink = userPage.getByRole("link", { name: "an agent", exact: true });
    await expect(timelineLink).toHaveAttribute("href", `/agents/${conversationId}`);
    await timelineLink.hover();
    const preview = userPage.getByRole("dialog", { name: "Agent conversation preview" });
    await expect(preview).toBeVisible();
    await expect(
      preview.getByRole("link", { name: "Open conversation", exact: true }),
    ).toHaveAttribute("href", `/agents/${conversationId}`);
    await expect(preview.getByText("Finished", { exact: true })).toBeVisible();
    await expect(preview.getByText("Execute", { exact: true })).toBeVisible();
    await timelineLink.click();
    await expect(userPage).toHaveURL(new RegExp(`/agents/${conversationId}$`));
    await expect(userPage.getByTestId("startedFromChip")).toBeVisible({ timeout: 15_000 });
    await expect(messageRows(userPage).first()).toBeVisible({ timeout: 15_000 });
    await awaitServerMutations(userPage);
  });

  test("deletes a run from the post view on client acceptance", async ({
    adminPage,
    post,
    workspaceActors,
  }) => {
    await connectFixtureModelAuth({ userId: workspaceActors.admin.userId });
    await post.navigateTo({ page: adminPage });

    await executeButton(adminPage).click();
    const dialog = executeDialog(adminPage);
    await pickDialogModel(adminPage, dialog, "Fixture: Echo");
    await dialog.getByTestId("executeConversationSubmit").click();

    await openRunsBlock(adminPage);
    const conversationId = await conversationIdOf(runCards(adminPage).first());
    await waitForGenerationSettled(conversationId);

    await openRunsBlock(adminPage);
    await runCards(adminPage).first().click({ button: "right" });
    await adminPage.getByRole("menuitem", { name: "Delete run" }).click();

    const confirm = adminPage.getByRole("alertdialog", { name: "Delete conversation" });
    await expect(confirm).toBeVisible();
    await confirm.getByRole("button", { name: "Delete", exact: true }).click();

    await expect(confirm).toBeHidden({ timeout: 5000 });
    await expect(adminPage.getByTestId("agentRunsBlock")).toHaveCount(0, { timeout: 5000 });
    await expect(adminPage.getByRole("link", { name: "an agent", exact: true })).toHaveCount(0);
    await expect(adminPage.getByText(/started an agent/, { exact: false })).toBeVisible();

    await awaitServerMutations(adminPage);
    expect(await getConversationDeletedAt(conversationId)).not.toBeNull();
  });

  test("runs with Codex from the dialog and names Codex on the run card", async ({
    adminPage,
    post,
    workspaceActors,
  }) => {
    const { userId } = workspaceActors.admin;
    await connectFixtureModelAuth({ userId });
    await connectFixtureModelAuth({ userId, provider: "OpenAICodex" });

    try {
      await post.navigateTo({ page: adminPage });
      await executeButton(adminPage).click();

      const dialog = executeDialog(adminPage);
      await expect(dialog).toBeVisible();
      await pickDialogAgent(adminPage, dialog, "Codex");
      await expect(dialogModelTrigger(dialog)).toContainText("Fixture: Codex agent");
      await dialog.getByTestId("executeConversationSubmit").click();
      await expect(dialog).toBeHidden({ timeout: 15_000 });

      await openRunsBlock(adminPage);
      const card = runCards(adminPage).first();
      await expect(card.locator('[data-agent-kind="codex"]')).toContainText("Codex");
      await expect(card).toHaveAttribute("title", /Codex/);

      const conversationId = await conversationIdOf(card);
      await awaitServerMutations(adminPage);
      await expect
        .poll(() => getConversationAgent(conversationId), { timeout: 15_000 })
        .toEqual({
          conversationType: "codex",
          modelId: "fixture:codex",
          modelProvider: "OpenAICodex",
        });
      await waitForGenerationSettled(conversationId);
    } finally {
      await disconnectFixtureModelAuth({ userId, provider: "OpenAICodex" });
    }
  });

  test("reports progress while it works and stamps the outcome when it finishes", async ({
    adminPage,
    post,
    workspaceActors,
  }) => {
    await connectFixtureModelAuth({ userId: workspaceActors.admin.userId });
    await post.navigateTo({ page: adminPage });

    await executeButton(adminPage).click();
    const dialog = executeDialog(adminPage);
    await pickDialogModel(adminPage, dialog, "Fixture: Execute run");
    await dialog.getByTestId("executeConversationSubmit").click();

    await openRunsBlock(adminPage);
    const conversationId = await conversationIdOf(runCards(adminPage).first());
    await waitForGenerationSettled(conversationId);

    await openRunsBlock(adminPage);
    const settled = runCards(adminPage).first();
    await expect(settled).toHaveAttribute("data-run-phase", "settled", { timeout: 15_000 });
    await expect(settled).toHaveAttribute("data-run-outcome", "complete");
    await expect(settled).toContainText(/Filed the three follow-ups/);

    await settled.click();
    await expect(adminPage).toHaveURL(new RegExp(`/agents/${conversationId}$`));

    await expect(adminPage.getByTestId("agentProgressUpdate")).toContainText(
      /started drafting the follow-ups/,
      { timeout: 15_000 },
    );

    const outcome = adminPage.getByTestId("taskOutcome");
    await expect(outcome).toHaveAttribute("data-task-outcome", "complete");
    await expect(outcome).toContainText(/Filed the three follow-ups/);
  });
});

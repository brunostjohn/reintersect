import { expect, type Locator, type Page } from "@playwright/test";
import {
  awaitServerMutations,
  test as base,
  createCircle,
  fillEditor,
  shortId,
  type TestCircle,
} from "$e2e/fixtures";

const test = base.extend<{ pollCircle: TestCircle }>({
  pollCircle: async ({ workspaceActors }, use) => {
    const circle = await createCircle({
      kind: "posts",
      organizationId: workspaceActors.workspace.id,
      ownerMemberId: workspaceActors.admin.memberId,
      members: [{ memberId: workspaceActors.user.memberId }],
    });
    await use(circle);
    await circle.deleteCircle();
  },
});

interface InsertPollOptions {
  page: Page;
  editor: Locator;
  container: Locator;
  question: string;
}

const insertPoll = async ({ page, editor, container, question }: InsertPollOptions) => {
  await editor.click();
  await editor.pressSequentially("/poll");
  await expect(page.getByRole("menuitem", { name: "Poll", exact: true })).toBeVisible();
  await editor.press("Enter");
  const poll = container.locator('fieldset[data-type="poll"]');
  const title = poll.getByLabel("Question", { exact: true });
  await expect(title).toBeFocused();
  await title.fill(question);
  await title.press("Enter");
  const first = poll.getByRole("textbox", { name: "Option 1", exact: true });
  await expect(first).toBeFocused();
  await first.fill("Monday morning");
  await first.press("Enter");
  const second = poll.getByRole("textbox", { name: "Option 2", exact: true });
  await expect(second).toBeFocused();
  await second.fill("Wednesday afternoon");
  return poll;
};

test("publishes polls in posts and replies, synchronizes teammate votes, and closes without losing results", async ({
  adminPage,
  userPage,
  pollCircle,
  workspaceActors,
}, testInfo) => {
  test.setTimeout(180_000);
  await adminPage.goto("/settings/preferences", { waitUntil: "load" });
  await adminPage.getByRole("combobox", { name: "Interface theme" }).click();
  await adminPage.getByRole("option", { name: "System", exact: true }).click();
  await adminPage.emulateMedia({ colorScheme: "light" });
  await expect(adminPage.locator("html")).not.toHaveClass(/dark/);
  await adminPage.goto(`/circles/${pollCircle.slug}`, { waitUntil: "load" });
  await adminPage.getByTestId("circleComposerButton").click();
  const dialog = adminPage.getByRole("dialog");
  await fillEditor({ locator: adminPage.getByTestId("titleEditor"), text: `Polls ${shortId()}` });
  const question = `When should we run the team demo? ${shortId()}`;
  await insertPoll({
    page: adminPage,
    editor: adminPage.getByTestId("contentEditor").getByRole("textbox"),
    container: dialog,
    question,
  });
  const draftPath = testInfo.outputPath("poll-draft-light.png");
  await adminPage.screenshot({ path: draftPath, animations: "disabled" });
  await testInfo.attach("poll-draft-light", { path: draftPath, contentType: "image/png" });
  await expect(dialog.getByRole("button", { name: "Post", exact: true })).toBeEnabled();
  await dialog.getByRole("button", { name: "Post", exact: true }).click();
  await expect(adminPage).toHaveURL(/\/conversation\//);
  const poll = adminPage.getByRole("region", { name: question, exact: true });
  await expect(poll.getByRole("radio", { name: /Monday morning/ })).toBeEnabled();
  await awaitServerMutations(adminPage);
  await userPage.goto(adminPage.url(), { waitUntil: "load" });
  const teammatePoll = userPage.getByRole("region", { name: question, exact: true });
  await teammatePoll.getByRole("radio", { name: /Monday morning/ }).check();
  await expect(poll.getByText("1 response", { exact: true })).toBeVisible();
  await poll.getByText("View responses", { exact: true }).click();
  await expect(poll.getByText(workspaceActors.user.name, { exact: true })).toBeVisible();
  await poll.getByText("View responses", { exact: true }).click();
  await poll.getByRole("radio", { name: /Wednesday afternoon/ }).check();
  await expect(teammatePoll.getByText("2 responses", { exact: true })).toBeVisible();
  await expect(teammatePoll.getByText("1 vote", { exact: true })).toHaveCount(2);

  for (const viewport of [
    { name: "desktop", width: 1280, height: 900 },
    { name: "phone", width: 390, height: 844 },
  ]) {
    await adminPage.setViewportSize(viewport);
    for (const colorScheme of ["dark", "light"] as const) {
      await adminPage.emulateMedia({ colorScheme });
      if (colorScheme === "dark") await expect(adminPage.locator("html")).toHaveClass(/dark/);
      else await expect(adminPage.locator("html")).not.toHaveClass(/dark/);
      await expect(poll).toBeVisible();
      await poll.scrollIntoViewIfNeeded();
      const path = testInfo.outputPath(`poll-${viewport.name}-${colorScheme}.png`);
      await adminPage.screenshot({ path, animations: "disabled" });
      await testInfo.attach(`poll-${viewport.name}-${colorScheme}`, {
        path,
        contentType: "image/png",
      });
      const bounds = await poll.boundingBox();
      expect(bounds?.width).toBeLessThanOrEqual(viewport.width);
    }
  }
  await adminPage.setViewportSize({ width: 1280, height: 900 });
  await awaitServerMutations(userPage);
  await userPage.context().setOffline(true);
  await teammatePoll.getByRole("radio", { name: /Wednesday afternoon/ }).check();
  await expect(teammatePoll.getByRole("radio", { name: /Wednesday afternoon/ })).toBeChecked();
  await poll.getByRole("button", { name: "Poll settings", exact: true }).click();
  await poll.getByRole("button", { name: "Close poll", exact: true }).click();
  await expect(poll.getByText("Closed", { exact: true })).toBeVisible();
  await awaitServerMutations(adminPage);
  await userPage.context().setOffline(false);
  await expect(teammatePoll.getByText("Closed", { exact: true })).toBeVisible();
  await expect(teammatePoll.getByRole("radio", { name: /Monday morning/ })).toBeChecked();
  await expect(teammatePoll.getByRole("radio", { name: /Wednesday afternoon/ })).not.toBeChecked();
  await expect(teammatePoll.getByText("1 vote", { exact: true })).toHaveCount(2);
  await expect(teammatePoll.getByRole("radio", { name: /Monday morning/ })).toBeDisabled();
  await expect(teammatePoll.getByText("2 responses", { exact: true })).toBeVisible();

  const composer = adminPage.getByTestId("post-floating-composer");
  const replyQuestion = `Which day works for a follow-up? ${shortId()}`;
  const draft = await insertPoll({
    page: adminPage,
    editor: composer.getByRole("textbox", { name: "Reply", exact: true }),
    container: composer,
    question: replyQuestion,
  });
  await draft.getByRole("checkbox", { name: "Allow multiple answers", exact: true }).check();
  await draft.getByRole("textbox", { name: "Option 2", exact: true }).press("Enter");
  await expect(draft.getByRole("textbox", { name: "Option 3", exact: true })).toBeFocused();
  await expect(composer.getByTestId("sendReplyButton")).toBeDisabled();
  await draft.getByRole("button", { name: "Remove option 3", exact: true }).click();
  await draft.getByRole("textbox", { name: "Option 2", exact: true }).press("Escape");
  await expect(composer.getByRole("textbox", { name: "Reply", exact: true })).toBeFocused();
  await expect(composer.getByTestId("sendReplyButton")).toBeEnabled();
  await composer.getByTestId("sendReplyButton").click();
  const replyPoll = userPage.getByRole("region", { name: replyQuestion, exact: true });
  await expect(replyPoll).toBeVisible();
  await replyPoll.getByRole("checkbox", { name: /Monday morning/ }).check();
  await replyPoll.getByRole("checkbox", { name: /Wednesday afternoon/ }).check();
  const authorReplyPoll = adminPage.getByRole("region", { name: replyQuestion, exact: true });
  await expect(authorReplyPoll.getByText("1 response", { exact: true })).toBeVisible();
  await expect(authorReplyPoll.getByText("1 vote", { exact: true })).toHaveCount(2);
  await replyPoll.getByRole("button", { name: "Remove my vote", exact: true }).click();
  await expect(authorReplyPoll.getByText("0 responses", { exact: true })).toBeVisible();
});

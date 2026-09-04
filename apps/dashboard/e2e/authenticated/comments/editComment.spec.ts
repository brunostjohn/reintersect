import { expect } from "@playwright/test";
import { createCircle, createPost, shortId, type TestCircle, test } from "$e2e/fixtures";
import { makeComment, makeThreadReply } from "$e2e/fixtures/comments";

test.describe("Editing comments", () => {
  let circle = "";
  let deleteCircle = () => Promise.resolve();
  let circleResource: TestCircle;
  let ownerMemberId = "";

  test.beforeAll(async ({ workspaceActors }) => {
    circleResource = await createCircle({
      organizationId: workspaceActors.workspace.id,
      ownerMemberId: workspaceActors.admin.memberId,
      members: [{ memberId: workspaceActors.user.memberId }],
    });
    ({ slug: circle, deleteCircle } = circleResource);
    ownerMemberId = workspaceActors.admin.memberId;
  });

  test.afterAll(async () => {
    await deleteCircle();
  });

  test("comment owner can edit their comment", async ({ adminPage }) => {
    const post = await createPost({
      authorMemberId: ownerMemberId,
      circle: circleResource,
      content: "Post for editing comments",
      title: "Edit Comment Test",
    });

    await post.navigateTo({ page: adminPage });

    const { content } = await makeComment({ page: adminPage });

    const reply = adminPage.locator('[id^="reply-"]').filter({ hasText: content }).first();
    await reply.hover();

    const ellipsis = reply.getByTestId("replyMoreOptions");
    await ellipsis.click();
    await adminPage.getByRole("menuitem", { name: "Edit" }).click();

    const editor = adminPage.locator("svelte=EditCommentEditor").first();
    await expect(editor).toBeVisible();

    const editableArea = editor.locator("[contenteditable]");
    await editableArea.click();
    await adminPage.keyboard.press("ControlOrMeta+a");
    await adminPage.keyboard.press("Backspace");
    const newContent = `Edited comment ${shortId()}`;
    await adminPage.keyboard.type(newContent);

    await editor.getByRole("button", { name: "Save" }).click();

    await expect(editor).not.toBeVisible();
    await expect(
      adminPage.locator('[id^="reply-"]').filter({ hasText: newContent }).first(),
    ).toBeVisible();
    await expect(adminPage.getByText("(edited)")).toBeVisible();

    await post.deletePost();
  });

  test("Mod+Enter saves the comment edit", async ({ adminPage }) => {
    const post = await createPost({
      authorMemberId: ownerMemberId,
      circle: circleResource,
      content: "Post for hotkey test",
      title: "Hotkey Comment Edit",
    });

    await post.navigateTo({ page: adminPage });

    const { content } = await makeComment({ page: adminPage });

    const reply = adminPage.locator('[id^="reply-"]').filter({ hasText: content }).first();
    await reply.hover();
    const ellipsis = reply.getByTestId("replyMoreOptions");
    await ellipsis.click();
    await adminPage.getByRole("menuitem", { name: "Edit" }).click();

    const editor = adminPage.locator("svelte=EditCommentEditor").first();
    const editableArea = editor.locator("[contenteditable]");
    await editableArea.click();
    await adminPage.keyboard.press("ControlOrMeta+a");
    await adminPage.keyboard.press("Backspace");
    const newContent = `Hotkey edited ${shortId()}`;
    await adminPage.keyboard.type(newContent);

    await adminPage.keyboard.press("ControlOrMeta+Enter");

    await expect(editor).not.toBeVisible();
    await expect(
      adminPage.locator('[id^="reply-"]').filter({ hasText: newContent }).first(),
    ).toBeVisible();

    await post.deletePost();
  });

  test("Escape cancels the comment edit", async ({ adminPage }) => {
    const post = await createPost({
      authorMemberId: ownerMemberId,
      circle: circleResource,
      content: "Post for cancel test",
      title: "Cancel Comment Edit",
    });

    await post.navigateTo({ page: adminPage });

    const { content } = await makeComment({ page: adminPage });

    const reply = adminPage.locator('[id^="reply-"]').filter({ hasText: content }).first();
    await reply.hover();
    const ellipsis = reply.getByTestId("replyMoreOptions");
    await ellipsis.click();
    await adminPage.getByRole("menuitem", { name: "Edit" }).click();

    const editor = adminPage.locator("svelte=EditCommentEditor").first();
    await expect(editor).toBeVisible();

    const editableArea = editor.locator("[contenteditable]");
    await editableArea.click();
    await adminPage.keyboard.press("ControlOrMeta+a");
    await adminPage.keyboard.press("Backspace");
    await adminPage.keyboard.type("This will be cancelled");

    await adminPage.keyboard.press("Escape");

    await expect(editor).not.toBeVisible();
    await expect(
      adminPage.locator('[id^="reply-"]').filter({ hasText: content }).first(),
    ).toBeVisible();

    await post.deletePost();
  });

  test("edit mode persists after navigating away and pressing browser back", async ({
    adminPage,
  }) => {
    const post = await createPost({
      authorMemberId: ownerMemberId,
      circle: circleResource,
      content: "Post for persist test",
      title: "Persist Comment Edit",
    });

    await post.navigateTo({ page: adminPage });

    const { content } = await makeComment({ page: adminPage });

    const reply = adminPage.locator('[id^="reply-"]').filter({ hasText: content }).first();
    await reply.hover();
    const ellipsis = reply.getByTestId("replyMoreOptions");
    await ellipsis.click();
    await adminPage.getByRole("menuitem", { name: "Edit" }).click();

    const editor = adminPage.locator("svelte=EditCommentEditor").first();
    await expect(editor).toBeVisible();

    const editableArea = editor.locator("[contenteditable]");
    await editableArea.click();
    await adminPage.keyboard.press("ControlOrMeta+a");
    await adminPage.keyboard.press("Backspace");
    const draftContent = `Draft comment ${shortId()}`;
    await adminPage.keyboard.type(draftContent);

    // Navigate away via sidebar link (SPA navigation preserves in-memory state)
    await adminPage.getByRole("link", { name: "Home" }).click();
    await expect(adminPage).toHaveURL("/");

    // Go back
    await adminPage.goBack();

    const editorAfterBack = adminPage.locator("svelte=EditCommentEditor").first();
    await expect(editorAfterBack).toBeVisible();
    await expect(editorAfterBack.locator("[contenteditable]")).toContainText(draftContent);

    await editorAfterBack.getByRole("button", { name: "Cancel" }).click();
    await post.deletePost();
  });

  test("non-owner does not see edit option on a comment", async ({ adminPage, userPage }) => {
    const post = await createPost({
      authorMemberId: ownerMemberId,
      circle: circleResource,
      content: "Post for permission test",
      title: "No Edit For Others",
    });

    await post.navigateTo({ page: adminPage });

    const { content } = await makeComment({ page: adminPage });

    const postUrl = adminPage.url();
    await userPage.goto(postUrl, { waitUntil: "load" });

    const reply = userPage.locator('[id^="reply-"]').filter({ hasText: content }).first();
    await expect(reply).toBeVisible();
    await reply.hover();

    const ellipsis = reply.getByTestId("replyMoreOptions");
    await expect(ellipsis).toBeVisible();
    await ellipsis.click();

    await expect(userPage.getByRole("menuitem", { name: "Edit" })).not.toBeVisible();

    await userPage.getByRole("menuitem", { name: "Share…" }).click();
    await expect(userPage.getByRole("menuitem", { name: "Copy link" })).toBeVisible();

    await userPage.keyboard.press("Escape");
    await post.deletePost();
  });

  test("edited comment is visible to other users", async ({ adminPage, userPage }) => {
    const post = await createPost({
      authorMemberId: ownerMemberId,
      circle: circleResource,
      content: "Post for cross-user test",
      title: "Cross User Comment Edit",
    });

    await post.navigateTo({ page: adminPage });

    const { content } = await makeComment({ page: adminPage });

    const reply = adminPage.locator('[id^="reply-"]').filter({ hasText: content }).first();
    await reply.hover();
    const ellipsis = reply.getByTestId("replyMoreOptions");
    await ellipsis.click();
    await adminPage.getByRole("menuitem", { name: "Edit" }).click();

    const editor = adminPage.locator("svelte=EditCommentEditor").first();
    const editableArea = editor.locator("[contenteditable]");
    await editableArea.click();
    await adminPage.keyboard.press("ControlOrMeta+a");
    await adminPage.keyboard.press("Backspace");
    const newContent = `Cross-user edited ${shortId()}`;
    await adminPage.keyboard.type(newContent);

    await editor.getByRole("button", { name: "Save" }).click();

    await expect(
      adminPage.locator('[id^="reply-"]').filter({ hasText: newContent }).first(),
    ).toBeVisible();

    const postUrl = adminPage.url();
    await userPage.goto(postUrl, { waitUntil: "load" });
    await expect(
      userPage.locator('[id^="reply-"]').filter({ hasText: newContent }).first(),
    ).toBeVisible();
    await expect(userPage.getByText("(edited)")).toBeVisible();

    await post.deletePost();
  });

  test("can edit a sub-reply", async ({ adminPage }) => {
    const post = await createPost({
      authorMemberId: ownerMemberId,
      circle: circleResource,
      content: "Post for sub-reply edit test",
      title: "Edit Sub-Reply",
    });

    await post.navigateTo({ page: adminPage });

    const { content: commentContent } = await makeComment({ page: adminPage });
    const { content: replyContent } = await makeThreadReply({
      page: adminPage,
      parentCommentText: commentContent,
    });

    const subreply = adminPage
      .locator('[id*="-subreply-"]')
      .filter({ hasText: replyContent })
      .first();
    await subreply.hover();

    const ellipsis = subreply.getByTestId("replyMoreOptions");
    await ellipsis.click();
    await adminPage.getByRole("menuitem", { name: "Edit" }).click();

    const editor = adminPage.locator("svelte=EditCommentEditor").first();
    const editableArea = editor.locator("[contenteditable]");
    await editableArea.click();
    await adminPage.keyboard.press("ControlOrMeta+a");
    await adminPage.keyboard.press("Backspace");
    const newContent = `Edited sub-reply ${shortId()}`;
    await adminPage.keyboard.type(newContent);

    await editor.getByRole("button", { name: "Save" }).click();

    await expect(
      adminPage.locator('[id*="-subreply-"]').filter({ hasText: newContent }).first(),
    ).toBeVisible();
    await expect(adminPage.getByText("(edited)")).toBeVisible();

    await post.deletePost();
  });
});

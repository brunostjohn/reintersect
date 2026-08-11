import { expect, type Page } from "@playwright/test";
import {
  awaitServerMutations,
  createTestCircle,
  createTestCircleMembership,
  createTestPost,
  openPost,
  shortId,
  type TestCircle,
  isolatedTest as test,
} from "$e2e/fixtures";

interface CreateEditablePostOptions {
  page: Page;
  postContent: string;
  postTitle: string;
}

test.describe("Editing posts", () => {
  let circle: TestCircle;
  let ownerMemberId = "";

  test.beforeAll(async ({ workspaceActors }) => {
    circle = await createTestCircle({
      organizationId: workspaceActors.workspace.id,
      ownerMemberId: workspaceActors.admin.memberId,
    });
    ownerMemberId = workspaceActors.admin.memberId;
    await createTestCircleMembership({ circle, memberId: workspaceActors.user.memberId });
  });

  test.afterAll(() => circle.deleteCircle());

  const makePost = async ({ page, postContent, postTitle }: CreateEditablePostOptions) => {
    const post = await createTestPost({
      authorMemberId: ownerMemberId,
      circle,
      content: postContent,
      title: postTitle,
    });
    await openPost({ page, post });

    return { deletePost: post.deletePost };
  };

  test("post owner can edit title and content", async ({ adminPage }) => {
    const { deletePost } = await makePost({
      page: adminPage,
      postTitle: "Editable Post",
      postContent: "Original content",
    });

    await adminPage.locator("svelte=PostActionsDropdown").click();
    await adminPage.getByRole("menuitem", { name: "Edit" }).click();

    const editor = adminPage.locator("svelte=EditPostEditor").first();
    await expect(editor).toBeVisible();

    // Edit the title
    const titleEditor = editor.locator("[contenteditable]").first();
    await titleEditor.click();
    await adminPage.keyboard.press("ControlOrMeta+a");
    await adminPage.keyboard.press("Backspace");
    const newTitle = `Edited Title ${shortId()}`;
    await adminPage.keyboard.type(newTitle);

    // Edit the content
    const contentEditor = editor.locator("[contenteditable]").last();
    await contentEditor.click();
    await adminPage.keyboard.press("ControlOrMeta+a");
    await adminPage.keyboard.press("Backspace");
    const newContent = `Edited content ${shortId()}`;
    await adminPage.keyboard.type(newContent);

    await editor.getByRole("button", { name: "Save" }).click();

    await expect(adminPage.getByTestId("postTitle").getByText(newTitle)).toBeVisible();
    await expect(adminPage.getByTestId("postContent").getByText(newContent)).toBeVisible();
    await expect(adminPage.getByText("(edited)")).toBeVisible();

    await deletePost();
  });

  test("Mod+Enter saves the edit", async ({ adminPage }) => {
    const { deletePost } = await makePost({
      page: adminPage,
      postTitle: "Hotkey Save",
      postContent: "Will be saved with hotkey",
    });

    await adminPage.locator("svelte=PostActionsDropdown").click();
    await adminPage.getByRole("menuitem", { name: "Edit" }).click();

    const editor = adminPage.locator("svelte=EditPostEditor").first();
    const contentEditor = editor.locator("[contenteditable]").last();
    await contentEditor.click();
    await adminPage.keyboard.press("ControlOrMeta+a");
    await adminPage.keyboard.press("Backspace");
    const newContent = `Hotkey saved ${shortId()}`;
    await adminPage.keyboard.type(newContent);

    await adminPage.keyboard.press("ControlOrMeta+Enter");

    await expect(editor).not.toBeVisible();
    await expect(adminPage.getByTestId("postContent").getByText(newContent)).toBeVisible();
    await expect(adminPage.getByText("(edited)")).toBeVisible();

    await deletePost();
  });

  test("Escape cancels the edit", async ({ adminPage }) => {
    const originalContent = "Should not change";
    const { deletePost } = await makePost({
      page: adminPage,
      postTitle: "Cancel Edit",
      postContent: originalContent,
    });

    await adminPage.locator("svelte=PostActionsDropdown").click();
    await adminPage.getByRole("menuitem", { name: "Edit" }).click();

    const editor = adminPage.locator("svelte=EditPostEditor").first();
    await expect(editor).toBeVisible();

    const contentEditor = editor.locator("[contenteditable]").last();
    await contentEditor.click();
    await adminPage.keyboard.press("ControlOrMeta+a");
    await adminPage.keyboard.press("Backspace");
    await adminPage.keyboard.type("This will be discarded");

    await adminPage.keyboard.press("Escape");

    await expect(editor).not.toBeVisible();
    await expect(adminPage.getByTestId("postContent").getByText(originalContent)).toBeVisible();

    await deletePost();
  });

  test("Cancel button cancels the edit", async ({ adminPage }) => {
    const originalContent = "Keep this content";
    const { deletePost } = await makePost({
      page: adminPage,
      postTitle: "Cancel Button",
      postContent: originalContent,
    });

    await adminPage.locator("svelte=PostActionsDropdown").click();
    await adminPage.getByRole("menuitem", { name: "Edit" }).click();

    const editor = adminPage.locator("svelte=EditPostEditor").first();
    await editor.getByRole("button", { name: "Cancel" }).click();

    await expect(editor).not.toBeVisible();
    await expect(adminPage.getByTestId("postContent").getByText(originalContent)).toBeVisible();

    await deletePost();
  });

  test("non-owner does not see edit option", async ({ adminPage, userPage }) => {
    const { deletePost } = await makePost({
      page: adminPage,
      postTitle: "Not Editable",
      postContent: "By other users",
    });

    const postUrl = adminPage.url();
    await userPage.goto(postUrl, { waitUntil: "load" });

    await userPage.locator("svelte=PostActionsDropdown").click();

    await expect(userPage.getByRole("menuitem", { name: "Copy conversation link" })).toBeVisible();
    await expect(userPage.getByRole("menuitem", { name: "Edit" })).not.toBeVisible();

    await userPage.keyboard.press("Escape");
    await deletePost();
  });

  test("edit mode persists after navigating away and pressing browser back", async ({
    adminPage,
  }) => {
    const { deletePost } = await makePost({
      page: adminPage,
      postTitle: "Persist Edit",
      postContent: "Original persisted",
    });

    await adminPage.locator("svelte=PostActionsDropdown").click();
    await adminPage.getByRole("menuitem", { name: "Edit" }).click();

    const editor = adminPage.locator("svelte=EditPostEditor").first();
    await expect(editor).toBeVisible();

    const contentEditor = editor.locator("[contenteditable]").last();
    await contentEditor.click();
    await adminPage.keyboard.press("ControlOrMeta+a");
    await adminPage.keyboard.press("Backspace");
    const draftContent = `Draft content ${shortId()}`;
    await adminPage.keyboard.type(draftContent);

    // Navigate away via sidebar link (SPA navigation preserves in-memory state)
    await adminPage.getByRole("link", { name: "Home" }).click();
    await expect(adminPage).toHaveURL("/");

    // Go back
    await adminPage.goBack();

    const editorAfterBack = adminPage.locator("svelte=EditPostEditor").first();
    await expect(editorAfterBack).toBeVisible();
    await expect(editorAfterBack.locator("[contenteditable]").last()).toContainText(draftContent);

    await editorAfterBack.getByRole("button", { name: "Cancel" }).click();
    await deletePost();
  });

  test("edited post is visible to other users", async ({ adminPage, userPage }) => {
    const { deletePost } = await makePost({
      page: adminPage,
      postTitle: "Cross User Edit",
      postContent: "Original text",
    });

    await adminPage.locator("svelte=PostActionsDropdown").click();
    await adminPage.getByRole("menuitem", { name: "Edit" }).click();

    const editor = adminPage.locator("svelte=EditPostEditor").first();
    const contentEditor = editor.locator("[contenteditable]").last();
    await contentEditor.click();
    await adminPage.keyboard.press("ControlOrMeta+a");
    await adminPage.keyboard.press("Backspace");
    const newContent = `Cross-user edit ${shortId()}`;
    await adminPage.keyboard.type(newContent);

    await editor.getByRole("button", { name: "Save" }).click();
    await expect(adminPage.getByTestId("postContent").getByText(newContent)).toBeVisible();
    await awaitServerMutations(adminPage);

    const postUrl = adminPage.url();
    await userPage.goto(postUrl, { waitUntil: "load" });
    await expect(userPage.getByTestId("postContent").getByText(newContent)).toBeVisible();
    await expect(userPage.getByText("(edited)")).toBeVisible();

    await deletePost();
  });
});

import { expect } from "@playwright/test";
import {
  awaitServerMutations,
  createCircle,
  createCircleMembership,
  createPost,
  shortId,
  type TestCircle,
  isolatedTest as test,
} from "$e2e/fixtures";

test.describe("Editing posts", () => {
  let circle: TestCircle;
  let ownerMemberId = "";

  test.beforeAll(async ({ workspaceActors }) => {
    circle = await createCircle({
      kind: "posts",
      organizationId: workspaceActors.workspace.id,
      ownerMemberId: workspaceActors.admin.memberId,
    });
    ownerMemberId = workspaceActors.admin.memberId;
    await createCircleMembership({ circle, memberId: workspaceActors.user.memberId });
  });

  test.afterAll(() => circle.deleteCircle());

  test("post owner can edit title and content", async ({ adminPage }) => {
    const post = await createPost({
      authorMemberId: ownerMemberId,
      circle,
      title: "Editable Post",
      content: "Original content",
    });
    await post.navigateTo({ page: adminPage });

    await adminPage
      .getByRole("article", { name: "Original post", exact: true })
      .getByRole("button", { name: "More options", exact: true })
      .click();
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
    await awaitServerMutations(adminPage);

    await post.deletePost();
  });

  test("Mod+Enter saves the edit", async ({ adminPage }) => {
    const post = await createPost({
      authorMemberId: ownerMemberId,
      circle,
      title: "Hotkey Save",
      content: "Will be saved with hotkey",
    });
    await post.navigateTo({ page: adminPage });

    await adminPage
      .getByRole("article", { name: "Original post", exact: true })
      .getByRole("button", { name: "More options", exact: true })
      .click();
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
    await awaitServerMutations(adminPage);

    await post.deletePost();
  });

  test("Escape cancels the edit", async ({ adminPage }) => {
    const originalContent = "Should not change";
    const post = await createPost({
      authorMemberId: ownerMemberId,
      circle,
      title: "Cancel Edit",
      content: originalContent,
    });
    await post.navigateTo({ page: adminPage });

    await adminPage
      .getByRole("article", { name: "Original post", exact: true })
      .getByRole("button", { name: "More options", exact: true })
      .click();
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

    await post.deletePost();
  });

  test("Cancel button cancels the edit", async ({ adminPage }) => {
    const originalContent = "Keep this content";
    const post = await createPost({
      authorMemberId: ownerMemberId,
      circle,
      title: "Cancel Button",
      content: originalContent,
    });
    await post.navigateTo({ page: adminPage });

    await adminPage
      .getByRole("article", { name: "Original post", exact: true })
      .getByRole("button", { name: "More options", exact: true })
      .click();
    await adminPage.getByRole("menuitem", { name: "Edit" }).click();

    const editor = adminPage.locator("svelte=EditPostEditor").first();
    await editor.getByRole("button", { name: "Cancel" }).click();

    await expect(editor).not.toBeVisible();
    await expect(adminPage.getByTestId("postContent").getByText(originalContent)).toBeVisible();

    await post.deletePost();
  });

  test("non-owner does not see edit option", async ({ adminPage, userPage }) => {
    const post = await createPost({
      authorMemberId: ownerMemberId,
      circle,
      title: "Not Editable",
      content: "By other users",
    });
    await post.navigateTo({ page: adminPage });

    await userPage.goto(post.url, { waitUntil: "load" });

    await userPage
      .getByRole("article", { name: "Original post", exact: true })
      .getByRole("button", { name: "More options", exact: true })
      .click();

    await expect(userPage.getByRole("menuitem", { name: "Edit" })).not.toBeVisible();

    await expect(userPage.getByRole("menuitem", { name: "Copy link" })).toBeVisible();

    await userPage.keyboard.press("Escape");
    await post.deletePost();
  });

  test("edit mode persists after navigating away and pressing browser back", async ({
    adminPage,
  }) => {
    const post = await createPost({
      authorMemberId: ownerMemberId,
      circle,
      title: "Persist Edit",
      content: "Original persisted",
    });
    await post.navigateTo({ page: adminPage });

    await adminPage
      .getByRole("article", { name: "Original post", exact: true })
      .getByRole("button", { name: "More options", exact: true })
      .click();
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
    await post.deletePost();
  });

  test("edited post is visible to other users", async ({ adminPage, userPage }) => {
    const post = await createPost({
      authorMemberId: ownerMemberId,
      circle,
      title: "Cross User Edit",
      content: "Original text",
    });
    await post.navigateTo({ page: adminPage });

    await adminPage
      .getByRole("article", { name: "Original post", exact: true })
      .getByRole("button", { name: "More options", exact: true })
      .click();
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

    await post.navigateTo({ page: userPage });
    await expect(userPage.getByTestId("postContent").getByText(newContent)).toBeVisible();
    await expect(userPage.getByText("(edited)")).toBeVisible();

    await post.deletePost();
  });
});

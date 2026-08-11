import { expect } from "@playwright/test";
import {
  attachFile,
  createCircle,
  createPost,
  type TestCircle,
  test,
  testImagePath,
} from "$e2e/fixtures";

test.describe("File uploads in comments", () => {
  let circle: TestCircle;
  let deleteCircle = () => Promise.resolve();
  let ownerMemberId = "";

  test.beforeAll(async ({ workspaceActors }) => {
    circle = await createCircle({
      organizationId: workspaceActors.workspace.id,
      ownerMemberId: workspaceActors.admin.memberId,
      members: [{ memberId: workspaceActors.user.memberId }],
    });
    ({ deleteCircle } = circle);
    ownerMemberId = workspaceActors.admin.memberId;
  });

  test.afterAll(async () => {
    await deleteCircle();
  });

  test("can add a comment with an image attachment", async ({ adminPage }) => {
    const post = await createPost({
      authorMemberId: ownerMemberId,
      circle,
      content: "Testing image in comments",
      title: "Comment Upload Test",
    });
    await post.navigateTo({ page: adminPage });

    const commentComposer = adminPage.locator("svelte=CreateNewPostReply");

    const attachButton = commentComposer.getByRole("button", { name: "Attach" });
    await attachFile({ page: adminPage, filePath: testImagePath, attachButton });

    const sendButton = commentComposer.getByTestId("sendReplyButton");
    await expect(sendButton).toBeEnabled();
    await sendButton.click();

    await expect(
      adminPage.locator("main").getByRole("img", { name: "gooseProfile.png" }),
    ).toBeVisible();
  });
});

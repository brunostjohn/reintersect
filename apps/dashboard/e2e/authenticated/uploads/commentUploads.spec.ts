import { expect } from "@playwright/test";
import {
  addMemberToCircle,
  attachFile,
  deleteCircle,
  makeCircle,
  makePost,
  test,
  testImagePath,
} from "$e2e/fixtures";

test.describe("File uploads in comments", () => {
  let circle = "";
  let circleName = "";

  test.beforeAll(async ({ adminPage, workspaceActors }) => {
    ({ slug: circle, name: circleName } = await makeCircle({ page: adminPage }));
    await addMemberToCircle({
      page: adminPage,
      circleSlug: circle,
      members: [workspaceActors.user],
    });
  });

  test.afterAll(async ({ adminPage }) => {
    await deleteCircle({ page: adminPage, name: circleName, slug: circle });
  });

  test("can add a comment with an image attachment", async ({ adminPage }) => {
    await makePost({
      page: adminPage,
      circle,
      postTitle: "Comment Upload Test",
      postContent: "Testing image in comments",
    });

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

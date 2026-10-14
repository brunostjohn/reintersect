import { expect } from "@playwright/test";
import {
  ALL_HANDS_LAUNCH_RETRO_POST_ID,
  ALL_HANDS_MENTION_VISUAL_COMMENT_ID,
  BRUNO_MEMBER_ID,
  DECISION_DEMO_POST_ID,
} from "@reintersect/database/seedIds";
import { shortId } from "$e2e/fixtures";
import { seededCircleChatOffTest as test } from "$e2e/fixtures/circleChat";
import { clearReplyDrafts } from "$e2e/fixtures/editorDrafts";
import { waitForHydratedTarget } from "$e2e/fixtures/virtualLists";

test.describe("seeded mentions", () => {
  test.describe.configure({ mode: "default" });

  test.beforeEach(async () => {
    await clearReplyDrafts({
      memberId: BRUNO_MEMBER_ID,
      postIds: [DECISION_DEMO_POST_ID, ALL_HANDS_LAUNCH_RETRO_POST_ID],
    });
  });

  test("keeps reply drafts scoped to the post when navigating through a mention", async ({
    adminPage,
  }) => {
    await adminPage.evaluate(() => {
      for (const key of Object.keys(localStorage)) {
        if (key.startsWith("drafts::")) localStorage.removeItem(key);
      }
    });

    await adminPage.goto("/circles/all-hands/conversation/mentions-all-hands-customer-notes", {
      waitUntil: "load",
    });

    const sourceComposer = adminPage.getByTestId("post-floating-composer");
    const sourceTextbox = sourceComposer.getByRole("textbox");
    const draft = `Source post draft ${shortId()}`;
    await sourceTextbox.click();
    await sourceTextbox.pressSequentially(`${draft} @launch`);
    await expect(
      adminPage
        .getByLabel("Mention suggestions")
        .getByText("Launch retro: what we should keep for the next release", {
          exact: true,
        }),
    ).toBeVisible();
    await adminPage.keyboard.press("Enter");

    const postMention = adminPage.getByRole("link", {
      name: "Conversation mention: All Hands, Launch retro: what we should keep for the next release",
    });
    await postMention.hover();
    const postDetails = adminPage.getByRole("dialog", {
      name: "All Hands, Launch retro: what we should keep for the next release mention details",
    });
    await expect(postDetails).toBeVisible();
    const postDetailsBox = await postDetails.boundingBox();
    if (!postDetailsBox) throw new Error("Post mention details are not visible");
    expect(postDetailsBox.width).toBeGreaterThan(384);
    expect(postDetailsBox.width).toBeLessThanOrEqual(480);
    const authorName = postDetails.getByText("Fabia Becaus", { exact: true });
    const circleLabel = postDetails.getByText(/All Hands/);
    await expect(circleLabel).toHaveCSS("white-space", "nowrap");
    const authorBox = await authorName.boundingBox();
    const circleBox = await circleLabel.boundingBox();
    if (!(authorBox && circleBox)) throw new Error("Post mention header is not visible");
    expect(circleBox.x - (authorBox.x + authorBox.width)).toBeLessThanOrEqual(12);
    await adminPage.mouse.move(0, 0);
    await expect(postDetails).not.toBeVisible();

    await postMention.focus();
    await adminPage.keyboard.press("Enter");

    await expect(adminPage).toHaveURL(
      "/circles/all-hands/conversation/mentions-all-hands-launch-retro",
    );
    await expect(adminPage.getByTestId("post-floating-composer").getByRole("textbox")).toBeEmpty();

    await adminPage.goBack();
    await expect(adminPage).toHaveURL(
      "/circles/all-hands/conversation/mentions-all-hands-customer-notes",
    );
    await expect(sourceComposer.getByRole("textbox")).toContainText(draft);
  });

  test("opens a post mention in a new tab with a modifier click", async ({ adminPage }) => {
    await adminPage.goto("/circles/all-hands/conversation/mentions-all-hands-customer-notes", {
      waitUntil: "load",
    });

    const sourceTextbox = adminPage.getByTestId("post-floating-composer").getByRole("textbox");
    await sourceTextbox.click();
    await sourceTextbox.pressSequentially("@launch");
    await expect(
      adminPage
        .getByLabel("Mention suggestions")
        .getByText("Launch retro: what we should keep for the next release", {
          exact: true,
        }),
    ).toBeVisible();
    await adminPage.keyboard.press("Enter");

    const postMention = adminPage.getByRole("link", {
      name: "Conversation mention: All Hands, Launch retro: what we should keep for the next release",
    });
    const openedPagePromise = adminPage.context().waitForEvent("page");
    await postMention.click({ modifiers: ["ControlOrMeta"] });
    const openedPage = await openedPagePromise;

    await expect(adminPage).toHaveURL(
      "/circles/all-hands/conversation/mentions-all-hands-customer-notes",
    );
    await expect(openedPage).toHaveURL(
      "/circles/all-hands/conversation/mentions-all-hands-launch-retro",
    );
    await openedPage.close();
  });

  test("shows unavailable visuals for seeded private circle and post mentions", async ({
    adminPage,
  }) => {
    await adminPage.goto(
      `/circles/all-hands/conversation/mentions-all-hands-launch-retro#reply-${ALL_HANDS_MENTION_VISUAL_COMMENT_ID}`,
      { waitUntil: "load" },
    );
    await waitForHydratedTarget(adminPage);

    const circleMention = adminPage.getByLabel("Circle mention: Fabia Only", { exact: true });
    const postMention = adminPage.getByLabel(
      "Conversation mention: Fabia Only, Private launch brief for the next customer cohort",
      { exact: true },
    );

    await expect(circleMention).toBeVisible({ timeout: 30_000 });
    await expect(circleMention).not.toHaveAttribute("role", "button");
    await expect(postMention).not.toHaveAttribute("role", "button");
    await expect(circleMention.getByLabel("Circle mention unavailable")).toBeVisible();
    await expect(postMention.getByLabel("Conversation mention unavailable")).toBeVisible();

    await circleMention.hover();
    const circleDetails = adminPage.getByRole("dialog", {
      name: "Fabia Only mention details",
    });
    await expect(circleDetails.getByText("Fabia Only", { exact: true })).toBeVisible();
    await expect(circleDetails.getByText("Deleted, or you don’t have access")).toBeVisible();
    await adminPage.mouse.move(0, 0);

    await postMention.hover();
    const postDetails = adminPage.getByRole("dialog", {
      name: "Fabia Only, Private launch brief for the next customer cohort mention details",
    });
    await expect(postDetails.getByText("Conversation unavailable", { exact: true })).toBeVisible();
    await expect(postDetails.getByText("Deleted, or you don’t have access")).toBeVisible();
  });
});

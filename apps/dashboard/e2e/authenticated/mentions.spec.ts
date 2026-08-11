import { expect, type Locator, type Page } from "@playwright/test";
import {
  addMemberToCircle,
  deleteCircle,
  fillEditor,
  makeCircleThroughUI,
  navigateToPerson,
  shortId,
  seededTest as test,
} from "$e2e/fixtures";

const FABIA_MEMBER_ID = "g3fqi8eda9sbsg1jd437idum";

const mockFabiaMention = async (page: Page) => {
  await page.route("**/multi-search", (route) =>
    route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        estimatedTotalHits: 1,
        hits: [
          {
            id: FABIA_MEMBER_ID,
            name: "Fabia Becaus",
            subtitle: "CEO / Co-founder",
            _federation: { indexUid: "members", queriesPosition: 0, weightedRankingScore: 1 },
          },
        ],
        limit: 20,
        offset: 0,
        processingTimeMs: 1,
      }),
    }),
  );
};

const moveCaretToEnd = (textbox: Locator) =>
  textbox.evaluate((element) => {
    const selection = window.getSelection();
    if (!selection) throw new Error("selection not found");

    element.focus();
    const range = document.createRange();
    range.selectNodeContents(element);
    range.collapse(false);
    selection.removeAllRanges();
    selection.addRange(range);
  });

const insertFabiaMention = async (page: Page, editor: Locator) => {
  const textbox = editor.getByRole("textbox");
  await textbox.focus();
  await textbox.pressSequentially("@fabia");
  await expect(
    page.getByLabel("Mention suggestions").getByText("Fabia Becaus", { exact: true }),
  ).toBeVisible();
  await page.keyboard.press("Enter");
};

const pointInText = (locator: Locator, expectedText: string, characterOffset: number) =>
  locator.evaluate(
    (element, { offset, text }) => {
      const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
      let node = walker.nextNode();
      while (node instanceof Text && !node.data.includes(text)) {
        node = walker.nextNode();
      }
      if (!(node instanceof Text)) throw new Error(`Text not found: ${text}`);

      const textStart = node.data.indexOf(text);
      const point = Math.min(textStart + offset, textStart + text.length - 1);
      const range = document.createRange();
      range.setStart(node, point);
      range.setEnd(node, point + 1);
      const rect = range.getBoundingClientRect();
      return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
    },
    { offset: characterOffset, text: expectedText },
  );

const selectBackwardThroughMention = (
  locator: Locator,
  fromText: string,
  characterOffset: number,
) =>
  locator.evaluate(
    (element, { offset, text }) => {
      const findTextNode = (root: Node, expectedText: string) => {
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
        let node = walker.nextNode();
        while (node instanceof Text && !node.data.includes(expectedText)) {
          node = walker.nextNode();
        }
        if (!(node instanceof Text)) throw new Error(`Text not found: ${expectedText}`);
        return node;
      };

      const mention = element.querySelector<HTMLElement>('[data-type="mention"]');
      if (!mention) throw new Error("mention not found");
      const fromNode = findTextNode(element, text);
      const mentionNode = findTextNode(mention, "Fabia Becaus");
      const selection = window.getSelection();
      if (!selection) throw new Error("selection not found");

      selection.setBaseAndExtent(
        fromNode,
        fromNode.data.indexOf(text) + offset,
        mentionNode,
        mentionNode.data.indexOf("Fabia Becaus") + 2,
      );
      document.dispatchEvent(new Event("selectionchange"));
    },
    { offset: characterOffset, text: fromText },
  );

const readSelection = (locator: Locator) =>
  locator.evaluate(() => {
    const selection = window.getSelection();
    if (!(selection && selection.rangeCount === 1)) throw new Error("selection not found");
    const fragment = selection.getRangeAt(0).cloneContents();
    const wrapper = document.createElement("div");
    wrapper.append(fragment);
    return {
      html: wrapper.innerHTML,
      mentionCount: wrapper.querySelectorAll('[data-type="mention"]').length,
      text: selection.toString(),
    };
  });

const composePostWithMentionPair = async (page: Page, circleSlug: string) => {
  await mockFabiaMention(page);
  await page.goto(`/circles/${circleSlug}`, { waitUntil: "load" });
  await page.getByTestId("circleComposerButton").click();
  await fillEditor({
    locator: page.getByTestId("titleEditor"),
    text: `Mention selection ${shortId()}`,
  });

  const contentEditor = page.getByTestId("contentEditor");
  const textbox = contentEditor.getByRole("textbox");
  const leadingText = `selection lead ${shortId()} `;
  const middleText = ` selection middle ${shortId()} `;
  const trailingText = ` selection tail ${shortId()}`;
  await fillEditor({ locator: contentEditor, text: leadingText });
  await insertFabiaMention(page, contentEditor);
  await textbox.pressSequentially(middleText.trimStart());
  await insertFabiaMention(page, contentEditor);
  await textbox.pressSequentially(trailingText.trimStart());

  return { contentEditor, leadingText, middleText, textbox, trailingText };
};

test.describe("mentions", () => {
  let circleSlug = "";
  let circleName = "";

  test.beforeAll(async ({ adminPage }) => {
    ({ slug: circleSlug, name: circleName } = await makeCircleThroughUI({ page: adminPage }));
    await addMemberToCircle({ page: adminPage, circleSlug });
  });

  test.afterAll(async ({ adminPage }) => {
    await deleteCircle({ page: adminPage, name: circleName, slug: circleSlug });
  });

  test("persists a post mention", async ({ adminPage }) => {
    await mockFabiaMention(adminPage);
    await adminPage.goto(`/circles/${circleSlug}`, { waitUntil: "load" });
    await adminPage.getByTestId("circleComposerButton").click();
    const title = `Mention delivery ${shortId()}`;
    const trailingText = ` please review ${shortId()}`;
    await fillEditor({ locator: adminPage.getByTestId("titleEditor"), text: title });
    await insertFabiaMention(adminPage, adminPage.getByTestId("contentEditor"));
    await adminPage
      .getByTestId("contentEditor")
      .getByRole("textbox")
      .pressSequentially(trailingText);
    await adminPage
      .getByRole("dialog")
      .getByRole("button", { name: /^Post$/ })
      .click();

    const postContent = adminPage.getByTestId("postContent").filter({ hasText: trailingText });
    const mention = postContent.getByRole("button", { name: "Person mention: Fabia Becaus" });
    await expect(mention).toBeVisible();
    await adminPage.reload({ waitUntil: "load" });
    await expect(mention).toBeVisible();
  });

  test("copies a rendered mention back into a composer", async ({ adminPage }) => {
    await mockFabiaMention(adminPage);
    await adminPage.goto(`/circles/${circleSlug}`, { waitUntil: "load" });
    await adminPage.getByTestId("circleComposerButton").click();
    await fillEditor({
      locator: adminPage.getByTestId("titleEditor"),
      text: `Copy mention ${shortId()}`,
    });
    await insertFabiaMention(adminPage, adminPage.getByTestId("contentEditor"));
    const trailingText = ` copy destination ${shortId()}`;
    await adminPage
      .getByTestId("contentEditor")
      .getByRole("textbox")
      .pressSequentially(trailingText);
    await adminPage
      .getByRole("dialog")
      .getByRole("button", { name: /^Post$/ })
      .click();

    const postContent = adminPage.getByTestId("postContent").filter({ hasText: trailingText });
    await expect(
      postContent.getByRole("button", { name: "Person mention: Fabia Becaus" }),
    ).toBeVisible();
    await postContent
      .locator("p")
      .first()
      .evaluate((paragraph) => {
        const selection = window.getSelection();
        const range = document.createRange();
        range.selectNodeContents(paragraph);
        selection?.removeAllRanges();
        selection?.addRange(range);
      });
    await adminPage.keyboard.press("ControlOrMeta+c");

    const commentComposer = adminPage.locator("svelte=CreateNewPostReply");
    await commentComposer.getByRole("textbox").click();
    await adminPage.keyboard.press("ControlOrMeta+v");

    await expect(
      commentComposer.getByRole("button", { name: "Person mention: Fabia Becaus" }),
    ).toBeVisible();
    await expect(
      commentComposer.locator(`.mention-chip[data-mention-id="${FABIA_MEMBER_ID}"]`),
    ).toBeVisible();
    await expect(commentComposer.getByRole("textbox")).toContainText(trailingText.trim());
  });

  test("keeps editable mention selection and deletion atomic", async ({ adminPage }) => {
    const { contentEditor, textbox, trailingText } = await composePostWithMentionPair(
      adminPage,
      circleSlug,
    );

    const editableMentions = contentEditor.locator(".mention-chip");
    await expect(editableMentions).toHaveCount(2);
    const editableUnselectedBackground = await editableMentions
      .first()
      .evaluate((element) => getComputedStyle(element).backgroundColor);

    await adminPage.getByTestId("titleEditor").getByRole("textbox").focus();
    await expect(editableMentions.first()).not.toHaveClass(/mention-chip-node-selected/);
    await textbox.click();
    await textbox.evaluate((element) => {
      const selection = window.getSelection();
      const range = document.createRange();
      range.selectNodeContents(element);
      selection?.removeAllRanges();
      selection?.addRange(range);
    });
    await expect(editableMentions.first()).toHaveClass(/mention-chip-node-selected/);
    await expect(editableMentions.nth(1)).toHaveClass(/mention-chip-node-selected/);
    await expect(textbox).toHaveClass(/ProseMirror-focused/);
    await expect(editableMentions.first()).not.toHaveCSS(
      "background-color",
      editableUnselectedBackground,
    );
    const editableInnerSelectionBackground = await editableMentions.first().evaluate((element) => {
      const label = element.lastElementChild ?? element;
      return getComputedStyle(label, "::selection").backgroundColor;
    });
    expect(editableInnerSelectionBackground).toBe("rgba(0, 0, 0, 0)");
    await adminPage.getByTestId("titleEditor").getByRole("textbox").focus();
    await expect(textbox).not.toHaveClass(/ProseMirror-focused/);
    await expect(editableMentions.first()).toHaveCSS(
      "background-color",
      editableUnselectedBackground,
    );

    await moveCaretToEnd(textbox);
    for (let index = 0; index < trailingText.length; index += 1) {
      await textbox.press("Backspace");
    }
    await textbox.press("Backspace");
    await expect(editableMentions).toHaveCount(2);
    await expect(editableMentions.nth(1)).toHaveClass(/mention-chip-node-selected/);
    await expect(editableMentions.nth(1)).not.toHaveCSS(
      "background-color",
      editableUnselectedBackground,
    );

    await textbox.press("Backspace");
    await expect(editableMentions).toHaveCount(1);
  });

  test("repairs rendered mention selection and canonicalizes partial copies", async ({
    adminPage,
  }) => {
    const { leadingText, middleText, trailingText } = await composePostWithMentionPair(
      adminPage,
      circleSlug,
    );

    await adminPage
      .getByRole("dialog")
      .getByRole("button", { name: /^Post$/ })
      .click();

    const postContent = adminPage.getByTestId("postContent").filter({ hasText: trailingText });
    const paragraph = postContent.locator("p").first();
    const mentions = postContent.getByRole("button", { name: "Person mention: Fabia Becaus" });
    await expect(mentions).toHaveCount(2);
    await expect(mentions.first()).toHaveClass(/inline-flex/);
    await expect(mentions.first()).toHaveCSS("transition-property", "box-shadow");
    const unselectedMentionBackground = await mentions
      .first()
      .evaluate((element) => getComputedStyle(element).backgroundColor);
    const lineMetrics = await paragraph.evaluate((element) => {
      const mention = element.querySelector<HTMLElement>(".mention-chip");
      if (!mention) throw new Error("mention not found");
      return {
        lineHeight: Number.parseFloat(getComputedStyle(element).lineHeight),
        mentionHeight: mention.getBoundingClientRect().height,
      };
    });
    expect(Math.abs(lineMetrics.lineHeight - lineMetrics.mentionHeight)).toBeLessThan(1);

    const tripleClickPoint = await pointInText(paragraph, middleText.trim(), 3);
    await adminPage.mouse.click(tripleClickPoint.x, tripleClickPoint.y, {
      clickCount: 3,
      delay: 80,
    });
    const tripleClickSelection = await readSelection(postContent);
    expect(tripleClickSelection.text).toContain(leadingText.trim());
    expect(tripleClickSelection.text).toContain(trailingText.trim());
    expect(tripleClickSelection.mentionCount).toBe(2);
    await expect(mentions.first()).toHaveAttribute("data-rei-selected", "");
    await expect(mentions.nth(1)).toHaveAttribute("data-rei-selected", "");
    const selectedMentionBackground = await mentions
      .first()
      .evaluate((element) => getComputedStyle(element).backgroundColor);
    expect(selectedMentionBackground).not.toBe(unselectedMentionBackground);
    const innerSelectionBackground = await mentions.first().evaluate((element) => {
      const label = element.lastElementChild ?? element;
      return getComputedStyle(label, "::selection").backgroundColor;
    });
    expect(innerSelectionBackground).toBe("rgba(0, 0, 0, 0)");

    await adminPage.evaluate(() => window.getSelection()?.removeAllRanges());
    await expect(mentions.first()).not.toHaveAttribute("data-rei-selected");
    await selectBackwardThroughMention(paragraph, middleText.trim(), 6);
    await expect(mentions.first()).toHaveAttribute("data-rei-selected", "");
    await expect(mentions.nth(1)).not.toHaveAttribute("data-rei-selected");
    const partialSelection = await readSelection(postContent);
    expect(partialSelection.text).toContain("Fabia Becaus");
    expect(partialSelection.text).toContain(middleText.trim().slice(0, 6));
    expect(partialSelection.mentionCount).toBe(1);

    const renderRoot = postContent.locator(".read-only").first();
    const clipboard = await renderRoot.evaluate((container) => {
      const clipboardData = new DataTransfer();
      const event = new ClipboardEvent("copy", {
        bubbles: true,
        cancelable: true,
      });
      Object.defineProperty(event, "clipboardData", { value: clipboardData });
      container.dispatchEvent(event);
      return {
        html: clipboardData.getData("text/html"),
        prevented: event.defaultPrevented,
        text: clipboardData.getData("text/plain"),
      };
    });
    expect(clipboard.prevented).toBe(true);
    expect(clipboard.html.match(/data-type="mention"/g)).toHaveLength(1);
    expect(clipboard.html).not.toContain("mention-chip");
    expect(clipboard.html).not.toContain('role="button"');
    expect(clipboard.html).not.toContain("data-rei-selected");
    expect(clipboard.html).not.toContain("<img");
    expect(clipboard.text).toContain("@Fabia Becaus");

    const commentComposer = adminPage.locator("svelte=CreateNewPostReply");
    const commentTextbox = commentComposer.getByRole("textbox");
    await commentTextbox.click();
    await commentTextbox.evaluate((element, payload) => {
      const clipboardData = new DataTransfer();
      clipboardData.setData("text/html", payload.html);
      clipboardData.setData("text/plain", payload.text);
      const event = new ClipboardEvent("paste", { bubbles: true, cancelable: true });
      Object.defineProperty(event, "clipboardData", { value: clipboardData });
      element.dispatchEvent(event);
    }, clipboard);

    await expect(
      commentComposer.locator(`.mention-chip[data-mention-id="${FABIA_MEMBER_ID}"]`),
    ).toHaveCount(1);
    await expect(commentTextbox).toContainText(middleText.trim().slice(0, 6));
  });

  test("keeps reply drafts scoped to the post when navigating through a mention", async ({
    adminPage,
  }) => {
    await adminPage.goto("/", { waitUntil: "load" });
    await adminPage.evaluate(() => {
      for (const key of Object.keys(localStorage)) {
        if (key.startsWith("drafts::")) {
          localStorage.removeItem(key);
        }
      }
    });

    await adminPage.goto("/circles/all-hands/conversation/mentions-all-hands-customer-notes", {
      waitUntil: "load",
    });

    const sourceComposer = adminPage.locator("svelte=CreateNewPostReply");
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

    const postMention = adminPage.getByRole("button", {
      name: "Post mention: All Hands, Launch retro: what we should keep for the next release",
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
    await expect(adminPage.locator("svelte=CreateNewPostReply").getByRole("textbox")).toBeEmpty();

    await adminPage.goBack();
    await expect(adminPage).toHaveURL(
      "/circles/all-hands/conversation/mentions-all-hands-customer-notes",
    );
    await expect(sourceComposer.getByRole("textbox")).toContainText(draft);
  });

  test("shows unavailable visuals for seeded private circle and post mentions", async ({
    adminPage,
  }) => {
    await adminPage.goto("/circles/all-hands/conversation/mentions-all-hands-launch-retro", {
      waitUntil: "load",
    });

    const circleMention = adminPage.getByLabel("Circle mention: Fabia Only", { exact: true });
    const postMention = adminPage.getByLabel(
      "Post mention: Fabia Only, Private launch brief for the next customer cohort",
      { exact: true },
    );

    await expect(circleMention).not.toHaveAttribute("role", "button");
    await expect(postMention).not.toHaveAttribute("role", "button");
    await expect(circleMention.getByLabel("Circle mention unavailable")).toBeVisible();
    await expect(postMention.getByLabel("Post mention unavailable")).toBeVisible();

    await circleMention.hover();
    await expect(adminPage.getByText("Circle unavailable", { exact: true })).toBeVisible();
    await expect(
      adminPage.getByText("This circle may have been deleted or isn’t available to you.", {
        exact: true,
      }),
    ).toBeVisible();
    await adminPage.mouse.move(0, 0);

    await postMention.hover();
    await expect(adminPage.getByText("This post isn’t available to you")).toBeVisible();
  });

  test("persists comment and direct-message mentions", async ({ adminPage }) => {
    await mockFabiaMention(adminPage);
    await adminPage.goto(`/circles/${circleSlug}`, { waitUntil: "load" });
    await adminPage.getByTestId("circleComposerButton").click();
    await fillEditor({ locator: adminPage.getByTestId("titleEditor"), text: `Reply ${shortId()}` });
    await fillEditor({ locator: adminPage.getByTestId("contentEditor"), text: "Reply target" });
    await adminPage
      .getByRole("dialog")
      .getByRole("button", { name: /^Post$/ })
      .click();

    const commentComposer = adminPage.locator("svelte=CreateNewPostReply");
    await insertFabiaMention(adminPage, commentComposer);
    const commentText = ` comment mention ${shortId()}`;
    await commentComposer.getByRole("textbox").pressSequentially(commentText);
    await commentComposer.getByTestId("sendReplyButton").click();
    const comment = adminPage.locator('[id^="reply-"]').filter({ hasText: commentText }).first();
    await expect(
      comment.locator(`.mention-chip[data-mention-id="${FABIA_MEMBER_ID}"]`),
    ).toBeVisible();

    await navigateToPerson({ page: adminPage, personName: "Fabia" });
    await insertFabiaMention(adminPage, adminPage.locator("body"));
    const messageText = ` message mention ${shortId()}`;
    await adminPage.locator("body").getByRole("textbox").last().pressSequentially(messageText);
    await adminPage.getByTestId("sendMessageButton").click();
    const message = adminPage.getByTestId("messageGroup").filter({ hasText: messageText });
    await expect(
      message.getByRole("button", { name: "Person mention: Fabia Becaus" }),
    ).toBeVisible();
  });
});

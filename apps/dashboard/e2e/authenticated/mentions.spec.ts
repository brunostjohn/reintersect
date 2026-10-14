import { expect, type Locator, type Page } from "@playwright/test";
import {
  awaitServerMutations,
  conversationWith,
  createCircle,
  dmMessage,
  fillEditor,
  isolatedTest,
  settlePendingServerMutations,
  shortId,
  type TestCircle,
} from "$e2e/fixtures";
import { PHONE_CONTEXT_OPTIONS } from "$e2e/fixtures/browserContext";

interface MentionTarget {
  firstName: string;
  memberId: string;
  name: string;
  subtitle: string;
}

interface MentionFixtures {
  circle: TestCircle;
  mentionTarget: MentionTarget;
}

const test = isolatedTest.extend<MentionFixtures>({
  circle: async ({ workspaceActors, adminPage }, use) => {
    const circle = await createCircle({
      kind: "posts",
      members: [{ memberId: workspaceActors.user.memberId }],
      organizationId: workspaceActors.workspace.id,
      ownerMemberId: workspaceActors.admin.memberId,
    });
    await use(circle);
    await settlePendingServerMutations(adminPage);
    await adminPage.goto("about:blank");
    await circle.deleteCircle();
  },
  mentionTarget: async ({ workspaceActors }, use) => {
    await use({
      firstName: workspaceActors.user.firstName,
      memberId: workspaceActors.user.memberId,
      name: workspaceActors.user.name,
      subtitle: workspaceActors.user.subtitle,
    });
  },
});

interface MockMentionOptions {
  page: Page;
  target: MentionTarget;
}

const mockMention = async ({ page, target }: MockMentionOptions) => {
  await page.route("**/multi-search", (route) =>
    route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        estimatedTotalHits: 1,
        hits: [
          {
            id: target.memberId,
            name: target.name,
            subtitle: target.subtitle,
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

interface InsertMentionOptions {
  editor: Locator;
  page: Page;
  target: MentionTarget;
}

const insertMention = async ({ editor, page, target }: InsertMentionOptions) => {
  const textbox = editor.getByRole("textbox");
  await textbox.click({ trial: true });
  await textbox.focus();
  await textbox.pressSequentially(`@${target.firstName.toLowerCase()}`);
  await expect(
    page.getByLabel("Mention suggestions").getByText(target.name, { exact: true }),
  ).toBeVisible();
  await page.keyboard.press("Enter");
};

const pointInText = (locator: Locator, expectedText: string, characterOffset: number) =>
  locator.evaluate(
    (element, { offset, text }) => {
      const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
      const findTextNode = (): Text => {
        const node = walker.nextNode();
        if (!(node instanceof Text)) throw new Error(`Text not found: ${text}`);
        if (node.data.includes(text)) return node;
        return findTextNode();
      };
      const node = findTextNode();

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

interface SelectBackwardThroughMentionOptions {
  characterOffset: number;
  fromText: string;
  locator: Locator;
  mentionName: string;
}

const selectBackwardThroughMention = ({
  characterOffset,
  fromText,
  locator,
  mentionName,
}: SelectBackwardThroughMentionOptions) =>
  locator.evaluate(
    (element, { expectedMentionName, offset, text }) => {
      const findTextNode = (root: Node, expectedText: string) => {
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
        const findMatch = (): Text => {
          const node = walker.nextNode();
          if (!(node instanceof Text)) throw new Error(`Text not found: ${expectedText}`);
          if (node.data.includes(expectedText)) return node;
          return findMatch();
        };
        return findMatch();
      };

      const mentionElement = element.querySelector<HTMLElement>('[data-type="mention"]');
      if (!mentionElement) throw new Error("mention not found");
      const fromNode = findTextNode(element, text);
      const mentionNode = findTextNode(mentionElement, expectedMentionName);
      const selection = window.getSelection();
      if (!selection) throw new Error("selection not found");

      selection.setBaseAndExtent(
        fromNode,
        fromNode.data.indexOf(text) + offset,
        mentionNode,
        mentionNode.data.indexOf(expectedMentionName) + 2,
      );
      document.dispatchEvent(new Event("selectionchange"));
    },
    { expectedMentionName: mentionName, offset: characterOffset, text: fromText },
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

interface ComposePostWithMentionPairOptions {
  circle: TestCircle;
  page: Page;
  target: MentionTarget;
}

const composePostWithMentionPair = async ({
  circle,
  page,
  target,
}: ComposePostWithMentionPairOptions) => {
  await mockMention({ page, target });
  await circle.navigateTo({ page });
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
  await insertMention({ editor: contentEditor, page, target });
  await textbox.pressSequentially(middleText.trimStart());
  await insertMention({ editor: contentEditor, page, target });
  await textbox.pressSequentially(trailingText.trimStart());

  return { contentEditor, leadingText, middleText, textbox, trailingText };
};

test.describe("mentions", () => {
  test("selects slash and mention suggestions with native touch taps", async ({
    browser,
    browserName,
    workspaceActors,
    circle,
    mentionTarget,
  }) => {
    const context = await browser.newContext({
      ...PHONE_CONTEXT_OPTIONS,
      isMobile: browserName !== "firefox",
      storageState: workspaceActors.adminStorageState,
    });
    const page = await context.newPage();

    try {
      await mockMention({ page, target: mentionTarget });
      await circle.navigateTo({ page });
      await page.getByRole("button", { name: "New conversation", exact: true }).tap();
      const input = page.getByTestId("contentEditor").getByRole("textbox");
      await input.tap();
      await input.pressSequentially("/");
      await page.getByRole("menuitem", { name: "Heading 1", exact: true }).tap();
      await expect(input).toBeFocused();
      await expect(input.locator("h1")).toBeAttached();
      await expect(input).not.toContainText("/");

      await input.pressSequentially("Touch heading");
      await input.press("Enter");
      await input.pressSequentially(`@${mentionTarget.firstName.toLowerCase()}`);
      await page
        .getByLabel("Mention suggestions")
        .getByText(mentionTarget.name, { exact: true })
        .tap();
      await expect(input).toBeFocused();
      await expect(
        input.getByLabel(`Person mention: ${mentionTarget.name}`, { exact: true }),
      ).toBeVisible();
      await expect(page.getByLabel("Mention suggestions")).not.toBeVisible();
      await input.pressSequentially(" after mention");
      await expect(input).toContainText("after mention");
    } finally {
      await settlePendingServerMutations(page);
      await context.close();
    }
  });

  test("persists a post mention", async ({ adminPage, circle, mentionTarget }) => {
    await mockMention({ page: adminPage, target: mentionTarget });
    await circle.navigateTo({ page: adminPage });
    await adminPage.getByTestId("circleComposerButton").click();
    const title = `Mention delivery ${shortId()}`;
    const trailingText = ` please review ${shortId()}`;
    await fillEditor({ locator: adminPage.getByTestId("titleEditor"), text: title });
    await insertMention({
      editor: adminPage.getByTestId("contentEditor"),
      page: adminPage,
      target: mentionTarget,
    });
    await adminPage
      .getByTestId("contentEditor")
      .getByRole("textbox")
      .pressSequentially(trailingText);
    await adminPage
      .getByRole("dialog")
      .getByRole("button", { name: /^Post$/ })
      .click();

    const postContent = adminPage.getByTestId("postContent").filter({ hasText: trailingText });
    const mention = postContent.getByRole("link", {
      name: `Person mention: ${mentionTarget.name}`,
    });
    await expect(mention).toBeVisible();
    await awaitServerMutations(adminPage);
    await adminPage.reload({ waitUntil: "load" });
    await expect(mention).toBeVisible();
  });

  test("copies a rendered mention back into a composer", async ({
    adminPage,
    circle,
    mentionTarget,
  }) => {
    await mockMention({ page: adminPage, target: mentionTarget });
    await circle.navigateTo({ page: adminPage });
    await adminPage.getByTestId("circleComposerButton").click();
    await fillEditor({
      locator: adminPage.getByTestId("titleEditor"),
      text: `Copy mention ${shortId()}`,
    });
    await insertMention({
      editor: adminPage.getByTestId("contentEditor"),
      page: adminPage,
      target: mentionTarget,
    });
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
      postContent.getByRole("link", { name: `Person mention: ${mentionTarget.name}` }),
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

    const commentComposer = adminPage.getByTestId("post-floating-composer");
    await commentComposer.getByRole("textbox").click();
    await adminPage.keyboard.press("ControlOrMeta+v");

    await expect(
      commentComposer.getByRole("link", { name: `Person mention: ${mentionTarget.name}` }),
    ).toBeVisible();
    await expect(
      commentComposer.locator(`.mention-chip[data-mention-id="${mentionTarget.memberId}"]`),
    ).toBeVisible();
    await expect(commentComposer.getByRole("textbox")).toContainText(trailingText.trim());
    await awaitServerMutations(adminPage);
  });

  test("keeps editable mention selection and deletion atomic", async ({
    adminPage,
    circle,
    mentionTarget,
  }) => {
    const { contentEditor, textbox, trailingText } = await composePostWithMentionPair({
      circle,
      page: adminPage,
      target: mentionTarget,
    });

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
    for (const _character of trailingText) {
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
    circle,
    mentionTarget,
  }) => {
    const { leadingText, middleText, trailingText } = await composePostWithMentionPair({
      circle,
      page: adminPage,
      target: mentionTarget,
    });

    await adminPage
      .getByRole("dialog")
      .getByRole("button", { name: /^Post$/ })
      .click();

    const postContent = adminPage.getByTestId("postContent").filter({ hasText: trailingText });
    const paragraph = postContent.locator("p").first();
    const mentions = postContent.getByRole("link", {
      name: `Person mention: ${mentionTarget.name}`,
    });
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
    await selectBackwardThroughMention({
      characterOffset: 6,
      fromText: middleText.trim(),
      locator: paragraph,
      mentionName: mentionTarget.name,
    });
    await expect(mentions.first()).toHaveAttribute("data-rei-selected", "");
    await expect(mentions.nth(1)).not.toHaveAttribute("data-rei-selected");
    const partialSelection = await readSelection(postContent);
    expect(partialSelection.text).toContain(mentionTarget.name);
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
    expect(clipboard.html).not.toContain("href=");
    expect(clipboard.html).not.toContain("data-rei-selected");
    expect(clipboard.html).not.toContain("<img");
    expect(clipboard.text).toContain(`@${mentionTarget.name}`);

    const commentComposer = adminPage.getByTestId("post-floating-composer");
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
      commentComposer.locator(`.mention-chip[data-mention-id="${mentionTarget.memberId}"]`),
    ).toHaveCount(1);
    await expect(commentTextbox).toContainText(middleText.trim().slice(0, 6));
    await awaitServerMutations(adminPage);
  });

  test("persists comment and direct-message mentions", async ({
    adminPage,
    circle,
    mentionTarget,
  }) => {
    await mockMention({ page: adminPage, target: mentionTarget });
    await circle.navigateTo({ page: adminPage });
    await adminPage.getByTestId("circleComposerButton").click();
    await fillEditor({ locator: adminPage.getByTestId("titleEditor"), text: `Reply ${shortId()}` });
    await fillEditor({ locator: adminPage.getByTestId("contentEditor"), text: "Reply target" });
    await adminPage
      .getByRole("dialog")
      .getByRole("button", { name: /^Post$/ })
      .click();

    const commentComposer = adminPage.getByTestId("post-floating-composer");
    await insertMention({ editor: commentComposer, page: adminPage, target: mentionTarget });
    const commentText = ` comment mention ${shortId()}`;
    await commentComposer.getByRole("textbox").pressSequentially(commentText);
    await commentComposer.getByTestId("sendReplyButton").click();
    const comment = adminPage.locator('[id^="reply-"]').filter({ hasText: commentText }).first();
    await expect(
      comment.locator(`.mention-chip[data-mention-id="${mentionTarget.memberId}"]`),
    ).toBeVisible();

    await conversationWith({ memberId: mentionTarget.memberId }).navigateTo({ page: adminPage });
    await insertMention({
      editor: adminPage.locator("body"),
      page: adminPage,
      target: mentionTarget,
    });
    const messageText = ` message mention ${shortId()}`;
    await adminPage.locator("body").getByRole("textbox").last().pressSequentially(messageText);
    await adminPage.getByTestId("sendMessageButton").click();
    const message = dmMessage(adminPage, messageText);
    await expect(
      message.getByRole("link", { name: `Person mention: ${mentionTarget.name}` }),
    ).toBeVisible();
    await awaitServerMutations(adminPage);
  });
});

import { expect, type Page } from "@playwright/test";
import { BRUNO_MEMBER_ID, REINTERSECT_ORG_ID } from "@reintersect/database";
import {
  awaitServerMutations,
  createCircle,
  createPost,
  seededTest,
  shortId,
  type TestCircle,
  isolatedTest as test,
} from "$e2e/fixtures";

const FABIA_SEARCH_AVATAR_URL = "https://placehold.co/64x64.png";

interface MockMemberHit {
  id: string;
  name: string;
  avatar?: string;
  subtitle?: string;
}

const mockMentionHits = async (page: Page, hits: Record<string, unknown>[]) => {
  await page.route("**/multi-search", async (route) => {
    await route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        estimatedTotalHits: hits.length,
        hits,
        limit: 20,
        offset: 0,
        processingTimeMs: 1,
      }),
    });
  });
};

const mockMentionMembers = async (page: Page, members: MockMemberHit[]) =>
  mockMentionHits(
    page,
    members.map((member) => ({
      ...member,
      _federation: { indexUid: "members", queriesPosition: 0, weightedRankingScore: 1 },
    })),
  );

test.describe("Composer TipTap menus", () => {
  let circle: TestCircle;
  let adminMemberId = "";
  let userMemberId = "";
  let adminName = "";
  let userName = "";
  let adminSubtitle = "";
  let userSubtitle = "";

  test.beforeAll(async ({ workspaceActors }) => {
    adminMemberId = workspaceActors.admin.memberId;
    userMemberId = workspaceActors.user.memberId;
    adminName = workspaceActors.admin.name;
    userName = workspaceActors.user.name;
    adminSubtitle = workspaceActors.admin.subtitle;
    userSubtitle = workspaceActors.user.subtitle;
    circle = await createCircle({
      kind: "posts",
      organizationId: workspaceActors.workspace.id,
      ownerMemberId: adminMemberId,
      members: [{ memberId: userMemberId }],
    });
  });

  test.afterAll(() => circle.deleteCircle());

  test.beforeEach(async ({ adminPage }) => {
    await circle.navigateTo({ page: adminPage });
    await adminPage.evaluate(() => {
      for (const key of Object.keys(localStorage)) {
        if (key.startsWith("drafts::")) {
          localStorage.removeItem(key);
        }
      }
    });
  });

  test("slash menu opens and accepts keyboard selection", async ({ adminPage }) => {
    await adminPage.getByTestId("circleComposerButton").click();
    await adminPage.getByRole("dialog").waitFor();

    const contentEditor = adminPage.getByTestId("contentEditor");
    const textbox = contentEditor.getByRole("textbox");
    await expect(textbox).toBeVisible();
    await textbox.click();

    await textbox.pressSequentially("/");

    const slashMenu = adminPage.getByRole("menu", { name: "Block commands" });
    await expect(slashMenu).toBeVisible();
    await expect(slashMenu.getByRole("menuitem", { name: "Heading 1" })).toBeVisible();
    await expect(slashMenu.getByRole("menuitem", { name: "Heading 2" })).toBeVisible();
    await expect(slashMenu.getByRole("menuitem", { name: "Quote" })).toBeVisible();
    await expect(slashMenu.getByRole("menuitem", { name: "List", exact: true })).toBeVisible();

    await adminPage.keyboard.press("ArrowDown");
    await adminPage.keyboard.press("Enter");
    await expect(slashMenu).not.toBeVisible();

    const headingText = `Slash heading ${shortId()}`;
    await textbox.pressSequentially(headingText);
    await expect(contentEditor.locator("h2")).toContainText(headingText);
  });

  test("slash menu dismisses with Escape", async ({ adminPage }) => {
    await adminPage.getByTestId("circleComposerButton").click();
    await adminPage.getByRole("dialog").waitFor();

    const textbox = adminPage.getByTestId("contentEditor").getByRole("textbox");
    await expect(textbox).toBeVisible();
    await textbox.click();

    await textbox.pressSequentially("/");
    const slashMenu = adminPage.getByRole("menu", { name: "Block commands" });
    await expect(slashMenu).toBeVisible();

    await adminPage.keyboard.press("Escape");
    await expect(slashMenu).not.toBeVisible();
  });

  test("slash menu filters commands and creates a code block", async ({ adminPage }) => {
    await adminPage.getByTestId("circleComposerButton").click();
    await adminPage.getByRole("dialog").waitFor();

    const contentEditor = adminPage.getByTestId("contentEditor");
    const textbox = contentEditor.getByRole("textbox");
    await expect(textbox).toBeVisible();
    await textbox.click();

    await textbox.pressSequentially("/code");

    const slashMenu = adminPage.getByRole("menu", { name: "Block commands" });
    await expect(slashMenu).toBeVisible();
    await expect(slashMenu.getByRole("menuitem", { name: "Code Block" })).toBeVisible();
    await expect(slashMenu.getByRole("menuitem", { name: "Heading 1" })).not.toBeVisible();

    await adminPage.keyboard.press("Enter");
    await expect(slashMenu).not.toBeVisible();

    const codeText = `const value = "${shortId()}";`;
    await textbox.pressSequentially(codeText);
    await expect(contentEditor.locator("pre code")).toContainText(codeText);
  });

  test("emoji suggestion menu opens and accepts keyboard selection", async ({ adminPage }) => {
    await adminPage.getByTestId("circleComposerButton").click();
    await adminPage.getByRole("dialog").waitFor();

    const contentEditor = adminPage.getByTestId("contentEditor");
    const textbox = contentEditor.getByRole("textbox");
    await expect(textbox).toBeVisible();
    await textbox.click();

    await textbox.pressSequentially(":rocket");

    const rocketSuggestion = adminPage.getByText(":rocket:", { exact: true });
    await expect(rocketSuggestion).toBeVisible();

    await adminPage.keyboard.press("Enter");

    await expect(contentEditor).toContainText("🚀");
    await expect(rocketSuggestion).not.toBeVisible();
  });

  test("title emoji suggestions keep Enter in the title", async ({ adminPage }) => {
    await adminPage.getByTestId("circleComposerButton").click();

    const titleEditor = adminPage.getByTestId("titleEditor");
    const title = titleEditor.getByRole("textbox");
    await title.pressSequentially(":rocket");

    const rocketSuggestion = adminPage.getByText(":rocket:", { exact: true });
    await expect(rocketSuggestion).toBeVisible();

    await adminPage.keyboard.press("Enter");

    await expect(titleEditor).toContainText("🚀");
    await expect(title).toBeFocused();
    await expect(title.locator("p")).toHaveCount(1);
    await expect(rocketSuggestion).not.toBeVisible();
  });

  test("mentions show delayed hover details, navigate on click, and filter self", async ({
    adminPage,
  }) => {
    await mockMentionMembers(adminPage, [
      { id: adminMemberId, name: adminName, subtitle: adminSubtitle },
      {
        id: userMemberId,
        name: userName,
        avatar: FABIA_SEARCH_AVATAR_URL,
        subtitle: userSubtitle,
      },
    ]);
    await adminPage.getByTestId("circleComposerButton").click();
    const textbox = adminPage.getByTestId("contentEditor").getByRole("textbox");
    await textbox.click();
    await textbox.pressSequentially("@fa");

    const suggestions = adminPage.getByLabel("Mention suggestions");
    await expect(suggestions.locator(`[data-mention-id="${adminMemberId}"]`)).toHaveCount(0);
    const userSuggestion = suggestions.locator(`[data-mention-id="${userMemberId}"]`);
    await expect(userSuggestion.getByText(userName, { exact: true })).toBeVisible();
    await expect(userSuggestion.locator(`img[alt="${userName}"]`)).toHaveAttribute(
      "src",
      FABIA_SEARCH_AVATAR_URL,
    );
    await adminPage.keyboard.press("Enter");

    const mention = adminPage.getByRole("link", { name: `Person mention: ${userName}` });
    await expect(mention).toBeVisible();
    const clockStart = new Date("2030-01-01T00:00:00Z");
    await adminPage.clock.install({ time: clockStart });
    await adminPage.clock.pauseAt(new Date(clockStart.getTime() + 60_000));
    await mention.hover();
    const details = adminPage.getByRole("dialog", { name: `${userName} mention details` });
    await adminPage.clock.fastForward(749);
    await expect(details).not.toBeVisible();
    await adminPage.clock.fastForward(1);
    await expect(details).toBeVisible();
    await adminPage.clock.resume();
    await expect(details.getByText(userName, { exact: true })).toBeVisible();
    const sharedCircleCount = details.getByRole("button", { name: /circle with you/u });
    await expect(sharedCircleCount).toBeVisible();
    const cardHeight = await details.evaluate((element) => element.getBoundingClientRect().height);
    await sharedCircleCount.hover();
    const sharedCircles = adminPage.getByLabel("Shared circles");
    await expect(sharedCircles).toContainText(circle.name);
    await expect(sharedCircles.getByRole("link", { name: circle.name })).toHaveAttribute(
      "href",
      `/circles/${circle.slug}`,
    );
    await expect
      .poll(() => details.evaluate((element) => element.getBoundingClientRect().height))
      .toBe(cardHeight);
    await adminPage.keyboard.press("Escape");
    await expect(sharedCircles).not.toBeVisible();
    await mention.click();
    await expect(adminPage).toHaveURL(`/people/${userMemberId}`);
  });

  test("mention suggestions can escape the desktop dialog without clipping", async ({
    adminPage,
  }) => {
    await adminPage.setViewportSize({ width: 960, height: 512 });
    await mockMentionMembers(
      adminPage,
      Array.from({ length: 14 }, (_, index) => ({
        id: `visible-member-${index}`,
        name: `Visible Person ${String(index).padStart(2, "0")}`,
      })),
    );
    await adminPage.getByTestId("circleComposerButton").click();

    const textbox = adminPage.getByTestId("contentEditor").getByRole("textbox");
    await textbox.click();
    await textbox.pressSequentially("@visible");

    const suggestions = adminPage.getByLabel("Mention suggestions");
    await expect(suggestions.getByText("Visible Person 00", { exact: true })).toBeVisible();
    await expect
      .poll(() =>
        suggestions.evaluate((element) => {
          const dialogElement = element.closest('[role="dialog"]');
          if (!dialogElement) return { escapes: false, visibleOutsideDialog: false };

          const dialogRect = dialogElement.getBoundingClientRect();
          const menuRect = element.getBoundingClientRect();
          const escapesAbove = menuRect.top < dialogRect.top;
          const y = escapesAbove
            ? (menuRect.top + dialogRect.top) / 2
            : (menuRect.bottom + dialogRect.bottom) / 2;
          const hit = document.elementFromPoint(menuRect.left + menuRect.width / 2, y);

          return {
            escapes: escapesAbove || menuRect.bottom > dialogRect.bottom,
            visibleOutsideDialog: hit !== null && element.contains(hit),
          };
        }),
      )
      .toEqual({ escapes: true, visibleOutsideDialog: true });
  });

  test("mention keyboard navigation scrolls and Tab cycles filters", async ({ adminPage }) => {
    await mockMentionMembers(
      adminPage,
      Array.from({ length: 14 }, (_, index) => ({
        id: `member-${index}`,
        name: `Person ${String(index).padStart(2, "0")}`,
      })),
    );
    await adminPage.getByTestId("circleComposerButton").click();
    const textbox = adminPage.getByTestId("contentEditor").getByRole("textbox");
    await textbox.click();
    await textbox.pressSequentially("@person");

    const suggestions = adminPage.getByLabel("Mention suggestions");
    const list = suggestions.getByTestId("mention-suggestion-list");
    await expect(suggestions.getByText("Person 00", { exact: true })).toBeVisible();
    await adminPage.keyboard.press("Tab");
    await expect(suggestions.getByRole("button", { name: "People" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(suggestions.getByLabel("Searching")).toBeVisible();

    const selected = suggestions.locator('[aria-selected="true"]');
    await expect(selected).toHaveAttribute("data-mention-id", "member-0");

    for (let index = 0; index < 11; index += 1) {
      await adminPage.keyboard.press("ArrowDown");
    }

    await expect(selected).toHaveAttribute("data-mention-id", "member-11");
    await expect
      .poll(async () =>
        selected.evaluate((element) => {
          const item = element.getBoundingClientRect();
          const container = element
            .closest('[data-testid="mention-suggestion-list"]')
            ?.getBoundingClientRect();
          return !!container && item.top >= container.top && item.bottom <= container.bottom;
        }),
      )
      .toBe(true);
    await expect(list).toBeVisible();
  });

  test("person mentions open a drawer before navigating from touch", async ({
    browser,
    workspaceActors,
  }) => {
    const context = await browser.newContext({
      baseURL: process.env.DASHBOARD_URL ?? "http://localhost:5177",
      hasTouch: true,
      isMobile: true,
      storageState: workspaceActors.adminStorageState,
      viewport: { width: 390, height: 844 },
    });
    const page = await context.newPage();
    try {
      await mockMentionMembers(page, [{ id: userMemberId, name: userName }]);
      await circle.navigateTo({ page });
      await page.getByTestId("circleComposerButtonMobile").click();
      const textbox = page.getByTestId("contentEditor").getByRole("textbox");
      await textbox.click();
      await textbox.pressSequentially("@fabia");
      await expect(
        page.getByLabel("Mention suggestions").getByText(userName, { exact: true }),
      ).toBeVisible();
      await page.keyboard.press("Enter");

      const mention = page.getByRole("button", { name: `Person mention: ${userName}` });
      const box = await mention.boundingBox();
      if (!box) throw new Error("Mention chip has no touch target");
      await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);

      const details = page.getByRole("dialog", { name: `${userName} mention details` });
      await expect(details).toBeVisible();
      await expect(page).toHaveURL(circle.url);

      await details.getByRole("link", { name: "Message" }).click();
      await expect(page).toHaveURL(`/people/${userMemberId}`);
    } finally {
      await context.close();
    }
  });

  test("post mentions open a drawer before navigating from touch", async ({
    browser,
    workspaceActors,
  }) => {
    const target = await createPost({
      authorMemberId: adminMemberId,
      circle,
      title: `Touch target ${shortId()}`,
    });
    const context = await browser.newContext({
      baseURL: process.env.DASHBOARD_URL ?? "http://localhost:5177",
      hasTouch: true,
      isMobile: true,
      storageState: workspaceActors.adminStorageState,
      viewport: { width: 390, height: 844 },
    });
    const page = await context.newPage();

    try {
      await mockMentionHits(page, [
        {
          author: { avatar: null, name: adminName },
          circle: { emoji: circle.emoji, name: circle.name },
          id: target.id,
          titleWithoutMarkdown: target.title,
          _federation: { indexUid: "posts", queriesPosition: 0, weightedRankingScore: 1 },
        },
      ]);
      await circle.navigateTo({ page });
      await page.getByTestId("circleComposerButtonMobile").click();
      const textbox = page.getByTestId("contentEditor").getByRole("textbox");
      await textbox.click();
      await textbox.pressSequentially("@touch");
      await expect(
        page.getByLabel("Mention suggestions").getByText(target.title, { exact: true }),
      ).toBeVisible();
      await page.keyboard.press("Enter");

      const mention = page.getByRole("button", {
        name: `Conversation mention: ${circle.name}, ${target.title}`,
      });
      await mention.click();

      const details = page.getByRole("dialog", {
        name: `${circle.name}, ${target.title} mention details`,
      });
      await expect(details).toBeVisible();
      await expect(page).toHaveURL(circle.url);

      await details.getByRole("link", { name: "Open conversation" }).click();
      await expect(page).toHaveURL(target.url);
    } finally {
      await context.close();
      await target.deletePost();
    }
  });

  test("backlink post references open a drawer before navigating from touch", async ({
    adminPage,
    browser,
    workspaceActors,
  }) => {
    const target = await createPost({
      authorMemberId: adminMemberId,
      circle,
      title: `Mention target ${shortId()}`,
    });
    const source = await createPost({
      authorMemberId: adminMemberId,
      circle,
      title: `Mention source ${shortId()}`,
    });

    try {
      await mockMentionHits(adminPage, [
        {
          author: { avatar: null, name: adminName },
          circle: { emoji: circle.emoji, name: circle.name },
          id: target.id,
          titleWithoutMarkdown: target.title,
          _federation: { indexUid: "posts", queriesPosition: 0, weightedRankingScore: 1 },
        },
      ]);
      await source.navigateTo({ page: adminPage });
      const composer = adminPage.getByTestId("post-floating-composer");
      const textbox = composer.getByRole("textbox");
      await textbox.click();
      await textbox.pressSequentially("Linked from @target");
      await expect(
        adminPage.getByLabel("Mention suggestions").getByText(target.title, { exact: true }),
      ).toBeVisible();
      await adminPage.keyboard.press("Enter");
      await composer.getByTestId("sendReplyButton").click();
      await awaitServerMutations(adminPage);

      const context = await browser.newContext({
        baseURL: process.env.DASHBOARD_URL ?? "http://localhost:5177",
        hasTouch: true,
        isMobile: true,
        storageState: workspaceActors.adminStorageState,
        viewport: { width: 390, height: 844 },
      });
      const page = await context.newPage();

      try {
        await target.navigateTo({ page });
        const reference = page.getByRole("button", {
          name: `${circle.name}, ${source.title}`,
        });
        await expect(reference).toBeVisible();
        await reference.click();

        const details = page.getByRole("dialog", { name: `${source.title} details` });
        await expect(details).toBeVisible();
        await expect(page).toHaveURL(target.url);

        await details.getByRole("link", { name: "Open reply" }).click();
        await expect(page).toHaveURL(
          new RegExp(`/circles/${circle.slug}/conversation/${source.id}`),
        );
      } finally {
        await context.close();
      }
    } finally {
      await source.deletePost();
      await target.deletePost();
    }
  });

  test("missing mention entities show an unavailable state", async ({ adminPage }) => {
    await mockMentionMembers(adminPage, [{ id: "missing-member", name: "Former Teammate" }]);
    await adminPage.getByTestId("circleComposerButton").click();
    const textbox = adminPage.getByTestId("contentEditor").getByRole("textbox");
    await textbox.click();
    await textbox.pressSequentially("@former");
    await expect(
      adminPage.getByLabel("Mention suggestions").getByText("Former Teammate", { exact: true }),
    ).toBeVisible();
    await adminPage.keyboard.press("Enter");

    const mention = adminPage.getByLabel("Person mention: Former Teammate", { exact: true });
    await expect(mention).not.toHaveAttribute("role", "button");
    await expect(mention.getByLabel("Person mention unavailable")).toBeVisible();
    const currentUrl = adminPage.url();
    await mention.click();
    await adminPage.mouse.move(0, 0);
    await expect(adminPage).toHaveURL(currentUrl);
    await expect(adminPage.getByText("Person unavailable", { exact: true })).not.toBeVisible();
    await mention.hover();
    const details = adminPage.getByRole("dialog", {
      name: "Former Teammate mention details",
    });
    await expect(details.getByText("Person unavailable", { exact: true })).toBeVisible();
    await expect(details.getByRole("button", { name: "Message" })).toHaveCount(0);
  });

  test("missing circle and post mentions show unavailable states", async ({ adminPage }) => {
    await mockMentionHits(adminPage, [
      {
        id: "missing-circle",
        name: "Former Circle",
        slug: "former-circle",
        _federation: { indexUid: "circles", queriesPosition: 0, weightedRankingScore: 1 },
      },
      {
        author: { name: "Former Author" },
        circle: { emoji: "💬", name: "Former Circle" },
        id: "missing-post",
        titleWithoutMarkdown: "Former Post",
        _federation: { indexUid: "posts", queriesPosition: 1, weightedRankingScore: 1 },
      },
    ]);
    await adminPage.getByTestId("circleComposerButton").click();
    const textbox = adminPage.getByTestId("contentEditor").getByRole("textbox");
    await textbox.click();
    await textbox.pressSequentially("@former");
    const suggestions = adminPage.getByLabel("Mention suggestions");
    await expect(suggestions.getByText("Former Circle", { exact: true })).toBeVisible();
    await adminPage.keyboard.press("Enter");
    const circleMention = adminPage.getByLabel("Circle mention: Former Circle", { exact: true });
    await expect(circleMention).not.toHaveAttribute("role", "button");
    await expect(circleMention.getByLabel("Circle mention unavailable")).toBeVisible();
    const currentUrl = adminPage.url();
    await circleMention.click();
    await adminPage.mouse.move(0, 0);
    await expect(adminPage).toHaveURL(currentUrl);
    const circleDetails = adminPage.getByRole("dialog", {
      name: "Former Circle mention details",
    });
    await expect(circleDetails).not.toBeVisible();
    await circleMention.hover();
    await expect(circleDetails.getByText("Former Circle", { exact: true })).toBeVisible();
    await expect(circleDetails.getByText("Deleted, or you don’t have access")).toBeVisible();
    await adminPage.mouse.move(0, 0);
    await expect(circleDetails).not.toBeVisible();

    await textbox.pressSequentially("@former");
    await expect(suggestions.getByText("Former Post", { exact: true })).toBeVisible();
    // pressSequentially runs a debounced search per keystroke, and every result
    // that lands resets the highlighted option to the first item. Matching hits
    // are visible before the last search settles, so a plain ArrowDown can be
    // undone by a later result and Enter then re-commits the circle. Retry
    // until the post really is highlighted.
    const highlighted = suggestions.locator('[aria-selected="true"]');
    await expect(async () => {
      await adminPage.keyboard.press("ArrowDown");
      await expect(highlighted).toHaveAttribute("data-mention-id", "missing-post");
    }).toPass();
    await adminPage.keyboard.press("Enter");
    const postMention = adminPage.getByLabel("Conversation mention: Former Circle, Former Post", {
      exact: true,
    });
    await expect(postMention).not.toHaveAttribute("role", "button");
    await expect(postMention.getByLabel("Conversation mention unavailable")).toBeVisible();
    await postMention.click();
    await adminPage.mouse.move(0, 0);
    await expect(adminPage).toHaveURL(currentUrl);
    const postDetails = adminPage.getByRole("dialog", {
      name: "Former Circle, Former Post mention details",
    });
    await expect(postDetails).not.toBeVisible();
    await postMention.hover();
    await expect(postDetails.getByText("Conversation unavailable", { exact: true })).toBeVisible();
    await expect(postDetails.getByText("Deleted, or you don’t have access")).toBeVisible();
  });

  test("mention suggestions expose loading and empty states", async ({ adminPage }) => {
    let releaseSearch: (() => void) | undefined;
    const searchGate = new Promise<void>((resolve) => {
      releaseSearch = resolve;
    });
    await adminPage.route("**/multi-search", async (route) => {
      await searchGate;
      await route.fulfill({
        contentType: "application/json",
        body: JSON.stringify({
          estimatedTotalHits: 0,
          hits: [],
          limit: 20,
          offset: 0,
          processingTimeMs: 1,
        }),
      });
    });
    await adminPage.getByTestId("circleComposerButton").click();
    const textbox = adminPage.getByTestId("contentEditor").getByRole("textbox");
    await textbox.click();
    await textbox.pressSequentially("@nothing");
    await expect(adminPage.getByLabel("Searching")).toBeVisible();
    releaseSearch?.();
    await expect(adminPage.getByText("No matches for “nothing”", { exact: true })).toBeVisible();
  });

  test("mention suggestions expose search failures", async ({ adminPage }) => {
    await adminPage.route("**/multi-search", (route) => route.fulfill({ status: 503 }));
    await adminPage.getByTestId("circleComposerButton").click();
    const textbox = adminPage.getByTestId("contentEditor").getByRole("textbox");
    await textbox.click();
    await textbox.pressSequentially("@failure");
    await expect(adminPage.getByText("Search is unavailable", { exact: true })).toBeVisible();
  });

  test("post titles do not activate mention suggestions", async ({ adminPage }) => {
    await mockMentionMembers(adminPage, [{ id: userMemberId, name: userName }]);
    await adminPage.getByTestId("circleComposerButton").click();
    const title = adminPage.getByTestId("titleEditor").getByRole("textbox");
    await title.click();
    await title.pressSequentially("@fabia");
    await expect(adminPage.getByLabel("Mention suggestions")).toHaveCount(0);
  });

  test("Enter moves from the post title to the body without submitting", async ({ adminPage }) => {
    await adminPage.getByTestId("circleComposerButton").click();

    const dialog = adminPage.getByRole("dialog");
    const title = adminPage.getByTestId("titleEditor").getByRole("textbox");
    const body = adminPage.getByTestId("contentEditor").getByRole("textbox");
    const postButton = dialog.getByRole("button", { name: "Post", exact: true });
    const originalUrl = adminPage.url();

    await title.pressSequentially(`Focus handoff ${shortId()}`);
    await body.pressSequentially("Body is ready to submit");
    await expect(postButton).toBeEnabled();
    await postButton.evaluate((button) => {
      const observer = new MutationObserver(() => {
        if (button.hasAttribute("disabled")) {
          button.setAttribute("data-observed-submit-pending", "true");
        }
      });
      observer.observe(button, { attributeFilter: ["disabled"], attributes: true });
    });

    await title.focus();
    const titleText = await title.textContent();
    await title.press("Enter");

    await expect(body).toBeFocused();
    await expect(title).toHaveText(titleText ?? "");
    await expect(title.locator("p")).toHaveCount(1);
    expect(await postButton.getAttribute("data-observed-submit-pending")).toBeNull();
    await expect(postButton).toBeEnabled();
    await expect(dialog).toBeVisible();
    await expect(adminPage).toHaveURL(originalUrl);
  });

  test("bubble menu appears for selected text and handles formatting", async ({ adminPage }) => {
    await adminPage.getByTestId("circleComposerButton").click();
    await adminPage.getByRole("dialog").waitFor();

    const contentEditor = adminPage.getByTestId("contentEditor");
    const textbox = contentEditor.getByRole("textbox");
    await expect(textbox).toBeVisible();
    await textbox.click();

    const bodyText = `Bubble format ${shortId()}`;
    await textbox.pressSequentially(bodyText);
    await adminPage.keyboard.press("ControlOrMeta+A");

    const toolbar = adminPage.getByRole("toolbar", { name: "Text formatting" });
    await expect(toolbar).toBeVisible();

    await toolbar.getByRole("button", { name: "Bold" }).click();

    await expect(contentEditor.locator("strong")).toContainText(bodyText);
  });

  test("Tab moves from selected text into the bubble menu toolbar", async ({ adminPage }) => {
    await adminPage.getByTestId("circleComposerButton").click();
    await adminPage.getByRole("dialog").waitFor();

    const contentEditor = adminPage.getByTestId("contentEditor");
    const textbox = contentEditor.getByRole("textbox");
    await expect(textbox).toBeVisible();
    await textbox.click();

    await textbox.pressSequentially(`Toolbar navigation ${shortId()}`);
    await adminPage.keyboard.press("ControlOrMeta+A");

    const toolbar = adminPage.getByRole("toolbar", { name: "Text formatting" });
    await expect(toolbar).toBeVisible();

    await adminPage.keyboard.press("Tab");
    await expect(toolbar.getByRole("button", { name: "Text style" })).toBeFocused();

    await adminPage.keyboard.press("ArrowRight");
    await expect(toolbar.getByRole("button", { name: "Bold" })).toBeFocused();

    await adminPage.keyboard.press("ArrowRight");
    await expect(toolbar.getByRole("button", { name: "Italic" })).toBeFocused();
  });
});

seededTest("seeded posts are searchable through Meilisearch", async ({ adminPage }) => {
  const circle = await createCircle({
    kind: "posts",
    organizationId: REINTERSECT_ORG_ID,
    ownerMemberId: BRUNO_MEMBER_ID,
  });

  try {
    await circle.navigateTo({ page: adminPage });
    await adminPage.getByTestId("circleComposerButton").click();
    const textbox = adminPage.getByTestId("contentEditor").getByRole("textbox");
    await textbox.click();
    await textbox.pressSequentially("@patterns");

    await expect(
      adminPage.getByText("Patterns from the first ten onboarding calls", { exact: true }),
    ).toBeVisible();
  } finally {
    await circle.deleteCircle();
  }
});

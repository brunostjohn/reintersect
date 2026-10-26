import { type Browser, expect, type Page } from "@playwright/test";
import {
  awaitServerMutations,
  conversationWith,
  createCircle,
  createPost,
  fillEditor,
  isolatedTest,
  shortId,
  waitForCircleSidebar,
} from "$e2e/fixtures";
import { waitForAppStartup } from "$e2e/fixtures/circleSurface";

const test = isolatedTest;

const MOD_ENTER_LABEL = /(?:⌘|Ctrl) Enter/;

type SendKeyControl = "Send messages with" | "Send replies with";

type AgentNounLabel = "Agents" | "Clankers";

const openPreferences = async (page: Page) => {
  await page.goto("/settings/preferences", { waitUntil: "load" });
  await waitForAppStartup(page);
  await expect(page.getByRole("heading", { name: "Preferences" })).toBeVisible();
};

const setSendKey = async (page: Page, control: SendKeyControl, option: string | RegExp) => {
  await openPreferences(page);
  await page.getByRole("combobox", { name: control }).click();
  await page.getByRole("option", { name: option, exact: typeof option === "string" }).click();
  await expect(page.getByRole("combobox", { name: control })).toContainText(
    typeof option === "string" ? option : MOD_ENTER_LABEL,
  );
};

const agentNounTrigger = (page: Page) =>
  page.getByRole("combobox", { name: "Assistant terminology" });

const agentsSectionLabel = (page: Page) =>
  page.getByTestId("agentsSidebar").locator('[data-sidebar="group-label"] span').first();

const setAgentNoun = async (page: Page, label: AgentNounLabel) => {
  await openPreferences(page);
  await agentNounTrigger(page).click();
  await page.getByRole("option", { name: label, exact: true }).click();
  await expect(agentNounTrigger(page)).toContainText(label);
};

const openAppWithSidebar = async (page: Page) => {
  await page.goto("/", { waitUntil: "load" });
  await waitForCircleSidebar(page);
};

test.describe("Preferences settings page", () => {
  test("shows the keyboard and appearance sections", async ({ adminPage }) => {
    await openPreferences(adminPage);

    await expect(adminPage.getByRole("heading", { name: "Keyboard" })).toBeVisible();
    await expect(adminPage.getByRole("heading", { name: "Appearance" })).toBeVisible();
    await expect(adminPage.getByRole("combobox", { name: "Send messages with" })).toBeVisible();
    await expect(adminPage.getByRole("combobox", { name: "Send replies with" })).toBeVisible();
    await expect(adminPage.getByRole("combobox", { name: "Interface theme" })).toBeVisible();
  });

  test("persists a send key choice across reloads", async ({ adminPage }) => {
    await setSendKey(adminPage, "Send messages with", MOD_ENTER_LABEL);

    await adminPage.reload({ waitUntil: "load" });

    await expect(adminPage.getByRole("combobox", { name: "Send messages with" })).toContainText(
      MOD_ENTER_LABEL,
    );
  });

  test("switches the interface theme", async ({ adminPage }) => {
    await openPreferences(adminPage);
    const themeTrigger = adminPage.getByRole("combobox", { name: "Interface theme" });

    await themeTrigger.click();
    await adminPage.getByRole("option", { name: "Dark" }).click();
    await expect(adminPage.locator("html")).toHaveClass(/dark/);

    await themeTrigger.click();
    await adminPage.getByRole("option", { name: "Light" }).click();
    await expect(adminPage.locator("html")).not.toHaveClass(/dark/);

    await adminPage.reload({ waitUntil: "load" });
    await expect(adminPage.locator("html")).not.toHaveClass(/dark/);
  });

  test("keyboard navigation opens settings from the app", async ({ adminHomePage }) => {
    await adminHomePage.keyboard.press("ControlOrMeta+Comma");

    await expect(adminHomePage).toHaveURL("/settings");
  });
});

test.describe("assistant terminology", () => {
  test("choosing Clankers renames the agents section across the app", async ({ adminPage }) => {
    try {
      await setAgentNoun(adminPage, "Clankers");

      await openAppWithSidebar(adminPage);
      await expect(agentsSectionLabel(adminPage)).toHaveText("Clankers");

      await adminPage.reload({ waitUntil: "load" });
      await waitForCircleSidebar(adminPage);
      await expect(agentsSectionLabel(adminPage)).toHaveText("Clankers");

      await adminPage.goto("/settings/agents", { waitUntil: "load" });
      await expect(adminPage.getByRole("heading", { name: "Clankers", exact: true })).toBeVisible();
      await expect(
        adminPage.getByRole("navigation", { name: "Clankers settings" }).first(),
      ).toBeVisible();
    } finally {
      await setAgentNoun(adminPage, "Agents");
    }
  });

  test("switching back to Agents restores the default wording", async ({ adminPage }) => {
    await setAgentNoun(adminPage, "Clankers");

    await openAppWithSidebar(adminPage);
    await expect(agentsSectionLabel(adminPage)).toHaveText("Clankers");

    await setAgentNoun(adminPage, "Agents");

    await openAppWithSidebar(adminPage);
    await expect(agentsSectionLabel(adminPage)).toHaveText("Agents");
  });
});

test.describe("Send key behavior", () => {
  test("messages: switching to mod+enter makes Enter insert a new line", async ({
    adminPage,
    workspaceActors,
  }) => {
    await setSendKey(adminPage, "Send messages with", MOD_ENTER_LABEL);
    await conversationWith({ memberId: workspaceActors.user.memberId }).navigateTo({
      page: adminPage,
    });

    const content = `Mod enter mode ${shortId()}`;
    const editor = adminPage.getByRole("textbox");
    await fillEditor({ locator: adminPage.locator("body"), text: content });

    await editor.press("Enter");
    await expect(editor.locator("p")).toHaveCount(2);
    await expect(editor).toContainText(content);

    await editor.press("ControlOrMeta+Enter");
    await expect(editor).toHaveText("");
    await expect(adminPage.getByText(content)).toBeVisible();
  });

  test("messages: in Enter mode Mod+Enter inserts a new line instead of sending", async ({
    adminPage,
    workspaceActors,
  }) => {
    await conversationWith({ memberId: workspaceActors.user.memberId }).navigateTo({
      page: adminPage,
    });

    const content = `Enter mode flip ${shortId()}`;
    const editor = adminPage.getByRole("textbox");
    await fillEditor({ locator: adminPage.locator("body"), text: content });

    await editor.press("ControlOrMeta+Enter");
    await expect(editor.locator("p")).toHaveCount(2);
    await expect(editor).toContainText(content);

    await editor.press("Enter");
    await expect(editor).toHaveText("");
    await expect(adminPage.getByText(content)).toBeVisible();
  });

  test("replies: switching to Enter sends, while an open slash menu keeps Enter", async ({
    adminPage,
    workspaceActors,
  }) => {
    await setSendKey(adminPage, "Send replies with", "Enter");

    const circle = await createCircle({
      kind: "posts",
      organizationId: workspaceActors.workspace.id,
      ownerMemberId: workspaceActors.admin.memberId,
    });

    try {
      const post = await createPost({
        authorMemberId: workspaceActors.admin.memberId,
        circle,
        content: "Post for send key behavior",
        title: "Send key post",
      });
      await post.navigateTo({ page: adminPage });

      try {
        const composer = adminPage.getByTestId("post-floating-composer");
        const editor = composer.getByRole("textbox");

        await editor.click();
        await editor.pressSequentially("/code");
        const slashMenu = adminPage.getByRole("menu", { name: "Block commands" });
        await expect(slashMenu).toBeVisible();
        await editor.press("Enter");
        await expect(slashMenu).not.toBeVisible();
        await expect(composer.locator("pre")).toBeVisible();
        await expect(adminPage.locator('[id^="reply-"]')).toHaveCount(0);

        await editor.press("ControlOrMeta+a");
        await editor.press("Backspace");

        const content = `Enter sends reply ${shortId()}`;
        await fillEditor({ locator: composer, text: content });

        await editor.press("ControlOrMeta+Enter");
        await expect(editor.locator("p")).toHaveCount(2);
        await expect(adminPage.locator('[id^="reply-"]')).toHaveCount(0);

        await editor.press("Enter");

        const reply = adminPage.locator('[id^="reply-"]').filter({ hasText: content });
        await expect(reply).toBeVisible();
        await expect(editor).toHaveText("");
        await awaitServerMutations(adminPage);
      } finally {
        await post.deletePost();
      }
    } finally {
      await circle.deleteCircle();
    }
  });
});

const withPhonePreferencesPage = async (browser: Browser, run: (page: Page) => Promise<void>) => {
  const context = await browser.newContext({
    baseURL: process.env.DASHBOARD_URL ?? "http://localhost:5177",
    hasTouch: true,
    isMobile: true,
    storageState: "e2e/.auth/admin.json",
    viewport: { width: 390, height: 844 },
  });
  const page = await context.newPage();

  try {
    await openPreferences(page);
    await run(page);
  } finally {
    await context.close();
  }
};

test.describe("Preferences on phones", () => {
  test("hides the keyboard section but keeps appearance", async ({ browser }) => {
    await withPhonePreferencesPage(browser, async (page) => {
      await expect(page.getByRole("heading", { name: "Appearance" })).toBeVisible();
      await expect(page.getByRole("combobox", { name: "Interface theme" })).toBeVisible();
      await expect(page.getByRole("heading", { name: "Keyboard" })).not.toBeVisible();
    });
  });
});

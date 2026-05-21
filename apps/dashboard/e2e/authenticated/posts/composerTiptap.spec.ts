import { expect } from "@playwright/test";
import { deleteCircle, makeCircle, shortId, test } from "$e2e/fixtures";

test.describe("Composer TipTap menus", () => {
  let circle = "";
  let circleName = "";

  test.beforeAll(async ({ adminPage }) => {
    ({ slug: circle, name: circleName } = await makeCircle({ page: adminPage }));
  });

  test.afterAll(async ({ adminPage }) => {
    await deleteCircle({ page: adminPage, name: circleName, slug: circle });
  });

  test.beforeEach(async ({ adminPage }) => {
    await adminPage.goto(`/circles/${circle}`, { waitUntil: "load" });
    await adminPage.evaluate(() => {
      for (const key of Object.keys(window.localStorage)) {
        if (key.startsWith("drafts::")) {
          window.localStorage.removeItem(key);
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

import type { Page } from "@playwright/test";
import { expect } from "@playwright/test";
import { disconnectFixtureModelAuth, test } from "$e2e/fixtures";

type PasteCallback = "ProviderPage" | "DeadLoopback";

const stubBeginOauth = (page: Page, callback: PasteCallback) =>
  page.route("**/rpc/model", async (route) => {
    const firstLine = (route.request().postData() ?? "").split("\n").find(Boolean) ?? "{}";
    const { id } = JSON.parse(firstLine) as { id?: string };

    await route.fulfill({
      contentType: "application/ndjson",
      body: `${JSON.stringify({
        _tag: "Exit",
        requestId: id,
        exit: {
          _tag: "Success",
          value: {
            flow: {
              _tag: "Paste",
              authoriseUrl: "https://example.test/oauth/authorize",
              callback,
            },
          },
        },
      })}\n`,
    });
  });

const leadParagraph = (dialog: ReturnType<Page["getByRole"]>) => dialog.locator("p").first();

const openConnectDialog = async (page: Page, provider: string) => {
  await page.goto("/settings/agents", { waitUntil: "load" });

  await page.getByRole("button", { name: /Add provider/ }).click();
  await page.getByRole("menuitem", { name: new RegExp(provider) }).click();

  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();

  return dialog;
};

test.describe("Settings — Connect a model provider", () => {
  test.beforeEach(async ({ workspaceActors }) => {
    await disconnectFixtureModelAuth({ userId: workspaceActors.admin.userId });
  });

  test("keeps the body on screen while the dialog closes", async ({ adminPage: page }) => {
    await stubBeginOauth(page, "ProviderPage");

    const dialog = await openConnectDialog(page, "Claude Code");
    await expect(leadParagraph(dialog)).toContainText("show you a code to paste back here");

    await page.addStyleTag({
      content: '[data-state="closed"] { animation-duration: 3s !important; }',
    });

    await page.keyboard.press("Escape");

    const closing = page.locator('[role="dialog"][data-state="closed"]');

    await expect(closing).toHaveCount(1);
    await expect(leadParagraph(closing)).toContainText("show you a code to paste back here");
    await expect(page.getByText("Getting things ready…")).toBeHidden();
  });

  test("warns Codex users the callback page will not load", async ({ adminPage: page }) => {
    await stubBeginOauth(page, "DeadLoopback");

    const dialog = await openConnectDialog(page, "Codex");
    const lead = leadParagraph(dialog);

    await expect(lead).toContainText("send you to a page that won't load. That's expected");
    await expect(lead).toContainText("its address is what you'll paste back here");
    await expect(lead).not.toContainText("show you a code");
    await expect(dialog.getByText("Paste address")).toBeVisible();
  });
});

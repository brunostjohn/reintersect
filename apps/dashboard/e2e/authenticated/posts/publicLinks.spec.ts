import { type APIRequestContext, expect, type Locator, type Page } from "@playwright/test";
import {
  createCircle,
  createPost,
  createPostReplies,
  createTestPostDecision,
  shortId,
  isolatedTest as test,
} from "$e2e/fixtures";

const E2E_BACKEND_URL = `http://127.0.0.1:${process.env.STACK_E2E_BACKEND_PORT ?? "3007"}`;

const PUBLIC_POST_URL = /\/post\/[A-Za-z0-9_-]{43}$/;

const PUBLIC_DECISION_URL = /\/decision\/[A-Za-z0-9_-]{43}$/;

const PUBLIC_TOKEN = /[A-Za-z0-9_-]{43}$/;

const publicLinkStatus = async (request: APIRequestContext, token: string) =>
  (await request.get(`${E2E_BACKEND_URL}/public-links/${token}`)).status();

const shareDialog = (page: Page, name: string) => page.getByRole("dialog", { name, exact: true });

const linkField = (dialog: Locator) =>
  dialog.getByRole("textbox", { name: "Public link", exact: true });

const manageChip = (scope: Locator | Page) =>
  scope.getByRole("button", { name: "Manage public link", exact: true });

const readLink = async (field: Locator) => {
  const url = await field.inputValue();
  const token = PUBLIC_TOKEN.exec(url)?.[0];

  if (token === undefined) throw new Error(`Expected a public link URL, got ${url}`);

  return { url, token };
};

const confirmUpdate = async (dialog: Locator, confirmation: string) => {
  await expect(dialog.getByText(confirmation, { exact: true })).toBeVisible();
  await dialog.getByRole("button", { name: "Update link", exact: true }).click();
};

test.describe("public links on posts", () => {
  test("a post link is created, updated, narrowed and stopped from the share dialog", async ({
    adminPage: page,
    request,
    workspaceActors,
  }) => {
    test.slow();

    const circle = await createCircle({
      kind: "posts",
      organizationId: workspaceActors.workspace.id,
      ownerMemberId: workspaceActors.admin.memberId,
    });
    const post = await createPost({ authorMemberId: workspaceActors.admin.memberId, circle });

    await post.navigateTo({ page });

    await page
      .getByRole("article", { name: "Original post", exact: true })
      .getByRole("button", { name: "More options", exact: true })
      .click();
    await page.getByRole("menuitem", { name: "Share publicly", exact: true }).click();
    await expect(page.getByRole("menu")).toBeHidden();

    const dialog = shareDialog(page, "Share this conversation publicly");
    const field = linkField(dialog);
    const replies = dialog.getByRole("switch", { name: "Include replies" });

    await expect(dialog.getByText("Public link is off", { exact: true })).toBeVisible();
    await expect(replies).toBeChecked();

    await dialog.getByRole("button", { name: "Create link", exact: true }).click();
    await expect(field).toHaveValue(PUBLIC_POST_URL, { timeout: 15_000 });

    const created = await readLink(field);

    expect(new URL(created.url).origin).not.toBe(new URL(page.url()).origin);
    await expect
      .poll(() => publicLinkStatus(request, created.token), { timeout: 15_000 })
      .toBe(200);

    await dialog.getByRole("button", { name: "Copy", exact: true }).click();
    await expect(dialog.getByText("Copied", { exact: true })).toBeAttached();
    await expect(page.locator("[data-sonner-toast]")).toHaveCount(0);

    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(manageChip(page)).toBeVisible();

    await createPostReplies({
      authorMemberId: workspaceActors.admin.memberId,
      post,
      contents: [`A reply after sharing ${shortId()}`],
    });

    await manageChip(page).click();
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText("1 new reply since")).toBeVisible({ timeout: 15_000 });

    await dialog.getByRole("button", { name: "Update link", exact: true }).click();
    await confirmUpdate(
      dialog,
      "Your current link will stop working. The new one shows everything as it is now.",
    );
    await expect(field).not.toHaveValue(created.url, { timeout: 15_000 });
    await expect(field).toHaveValue(PUBLIC_POST_URL);
    await expect(dialog.getByText("As it was on")).toBeVisible();

    const updated = await readLink(field);

    await expect
      .poll(() => publicLinkStatus(request, created.token), { timeout: 15_000 })
      .toBe(404);
    await expect
      .poll(() => publicLinkStatus(request, updated.token), { timeout: 15_000 })
      .toBe(200);

    await replies.click();
    await confirmUpdate(
      dialog,
      "The new link leaves out replies. Your current link will stop working.",
    );
    await expect(field).not.toHaveValue(updated.url, { timeout: 15_000 });
    await expect(field).toHaveValue(PUBLIC_POST_URL);
    await expect(replies).not.toBeChecked();
    await expect(
      dialog.getByText("Can see a copy of the conversation, without replies.", { exact: true }),
    ).toBeVisible();

    const narrowed = await readLink(field);

    await expect
      .poll(() => publicLinkStatus(request, updated.token), { timeout: 15_000 })
      .toBe(404);

    await dialog.getByRole("button", { name: "Stop sharing", exact: true }).click();
    await expect(field).toBeHidden();
    await expect(dialog.getByText("Public link is off", { exact: true })).toBeVisible();
    await expect(dialog.getByRole("button", { name: "Create link", exact: true })).toBeVisible();

    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(manageChip(page)).toHaveCount(0);
    await expect
      .poll(() => publicLinkStatus(request, narrowed.token), { timeout: 15_000 })
      .toBe(404);

    await post.deletePost();
    await circle.deleteCircle();
  });

  test("a decision is shared from its menu and marked on the decision card", async ({
    adminPage: page,
    request,
    workspaceActors,
  }) => {
    const circle = await createCircle({
      kind: "posts",
      organizationId: workspaceActors.workspace.id,
      ownerMemberId: workspaceActors.admin.memberId,
    });
    const post = await createPost({ authorMemberId: workspaceActors.admin.memberId, circle });

    await createTestPostDecision({ post, resolvedByMemberId: workspaceActors.admin.memberId });
    await post.navigateTo({ page });

    const decision = page.getByTestId("decisionBlock");

    await expect(decision).toBeVisible({ timeout: 30_000 });
    await expect(manageChip(decision)).toHaveCount(0);

    await decision.getByRole("button", { name: "Decision actions", exact: true }).click();
    await page.getByRole("menuitem", { name: "Share publicly", exact: true }).click();
    await expect(page.getByRole("menu")).toBeHidden();

    const dialog = shareDialog(page, "Share this decision publicly");
    const field = linkField(dialog);

    await dialog.getByRole("button", { name: "Create link", exact: true }).click();
    await expect(field).toHaveValue(PUBLIC_DECISION_URL, { timeout: 15_000 });

    const { token } = await readLink(field);

    await expect.poll(() => publicLinkStatus(request, token), { timeout: 15_000 }).toBe(200);

    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(manageChip(decision)).toBeVisible();
    await expect(manageChip(page)).toHaveCount(1);

    await post.deletePost();
    await circle.deleteCircle();
  });
});

import { expect } from "@playwright/test";
import {
  awaitServerMutations,
  createCircle,
  isolatedTest,
  postAppStreamRawBody,
  shortId,
  type TestCircle,
} from "$e2e/fixtures";

interface AppStreamSettingsFixtures {
  circle: TestCircle;
}

const test = isolatedTest.extend<AppStreamSettingsFixtures>({
  circle: async ({ workspaceActors }, use) => {
    const circle = await createCircle({
      kind: "posts",
      organizationId: workspaceActors.workspace.id,
      ownerMemberId: workspaceActors.admin.memberId,
    });
    await use(circle);
    await circle.deleteCircle();
  },
});

const SYNC_TIMEOUT = { timeout: 30_000 };

test("admins create, verify and revoke a webhook from circle settings", async ({
  adminContext,
  adminPage,
  circle,
  request,
}) => {
  const name = `Deploys ${shortId()}`;
  const title = "Deploy finished";
  await adminContext.grantPermissions(["clipboard-read", "clipboard-write"]);

  await adminPage.goto(`/settings/circle/${circle.slug}`, { waitUntil: "load" });
  await adminPage
    .getByRole("navigation", { name: `${circle.name} settings` })
    .getByRole("link", { name: /^Webhooks/ })
    .click();
  await expect(adminPage).toHaveURL(`/settings/circle/${circle.slug}/webhooks`);

  const list = adminPage.getByRole("list", { name: "Webhooks" });
  await list.getByRole("button", { name: "Add webhook" }).click();
  const dialog = adminPage.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await dialog.getByLabel("Name").fill(name);
  await dialog.getByRole("button", { name: "Create webhook" }).click();

  const urlField = dialog.getByTestId("app-stream-url");
  await expect(urlField).toBeVisible();
  const url = (await urlField.textContent())?.trim() ?? "";
  expect(url).toContain("/hooks/");

  await dialog.getByRole("button", { name: "Copy URL" }).click();
  await expect(dialog.getByRole("button", { name: "Copied" })).toBeVisible();
  expect(await adminPage.evaluate(() => navigator.clipboard.readText())).toBe(url);

  const event = await request.post(url, { data: { body: "Build 42 is live.", title } });
  expect(event.status()).toBe(200);

  await adminPage.goto(`/circles/${circle.slug}/app-streams`, { waitUntil: "load" });
  await expect(adminPage.getByRole("link").filter({ hasText: title })).toHaveCount(1, SYNC_TIMEOUT);

  const invalidStatus = await postAppStreamRawBody({
    body: "{not json",
    contentType: "application/json",
    request,
    url,
  });
  expect(invalidStatus).toBe(400);

  await adminPage.goto(`/settings/circle/${circle.slug}/webhooks`, { waitUntil: "load" });
  const row = list.getByRole("listitem").filter({ hasText: name });
  await expect(row).toBeVisible(SYNC_TIMEOUT);
  await expect(row.getByText("Failing", { exact: true }).filter({ visible: true })).toBeVisible(
    SYNC_TIMEOUT,
  );
  await expect(row.getByText("Last event failed", { exact: true })).toBeVisible();

  await row.getByRole("button", { name: `Actions for ${name}` }).click();
  await adminPage.getByRole("menuitem", { name: "Revoke", exact: true }).click();
  const revokeDialog = adminPage.getByRole("alertdialog", { name: `Revoke ${name}?` });
  await revokeDialog.getByRole("button", { name: "Revoke webhook" }).click();
  await expect(revokeDialog).toHaveCount(0);
  await expect(row.getByText("Revoked", { exact: true }).filter({ visible: true })).toBeVisible();
  await awaitServerMutations(adminPage);

  const response = await request.post(url, { data: { body: "Sent after revoking" } });
  expect(response.status()).toBe(410);

  await awaitServerMutations(adminPage);
});

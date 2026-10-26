import { expect } from "@playwright/test";
import { createReintersectClient, ReintersectApiKeyInvalidError } from "@reintersect/sdk";
import { createCircle, createPost, shortId, test } from "$e2e/fixtures";

const PUBLIC_API_BASE_URL = process.env.BACKEND_URL ?? "http://localhost:3007";

const replyDocument = (text: string) => ({
  content: [{ content: [{ text, type: "text" }], type: "paragraph" }],
  type: "doc",
});

test.describe("Settings — API keys", () => {
  test("uses a read-write key for a live SDK reply lifecycle, then revokes and deletes it", async ({
    adminPage: page,
    workspaceActors,
  }) => {
    const circle = await createCircle({
      kind: "posts",
      name: `Public API journey ${shortId()}`,
      organizationId: workspaceActors.workspace.id,
      ownerMemberId: workspaceActors.admin.memberId,
    });

    try {
      const conversation = await createPost({
        authorMemberId: workspaceActors.admin.memberId,
        circle,
        content: "A conversation for the public API browser journey",
        title: "Public API journey",
      });
      const conversationId = conversation.id;

      const keyName = `SDK journey ${shortId()}`;

      await page.goto("/settings/developer/api-keys");
      await expect(page).toHaveURL("/settings/developer/api-keys");
      await expect(page.getByRole("heading", { name: "API keys", exact: true })).toBeVisible();

      await page.getByRole("button", { name: "Create API key" }).click();

      const createDialog = page.getByRole("dialog", { name: "Create API key" });
      await expect(createDialog).toBeVisible();
      await createDialog.getByLabel("Key name").fill(keyName);
      await createDialog.getByRole("combobox", { name: "Access" }).click();
      await page.getByRole("option", { name: "Read and write" }).click();
      await expect(createDialog.getByRole("button", { name: "Create key" })).toBeEnabled();
      await createDialog.getByRole("button", { name: "Create key" }).click();

      const secret = page.getByTestId("created-api-key");
      await expect(secret).toBeVisible();
      const apiKey = (await secret.innerText()).trim();
      expect(apiKey).toMatch(/^rei_/u);

      const saveDialog = page.getByRole("dialog", { name: "Save your API key" });
      await saveDialog.getByRole("button", { name: "Done" }).click();
      await expect(saveDialog).not.toBeVisible();

      const keyRow = page
        .locator("[data-api-key-row]")
        .filter({ has: page.getByText(keyName, { exact: true }) });
      await expect(keyRow).toBeVisible({ timeout: 30_000 });
      await expect(keyRow).toContainText("Read and write");
      await expect(keyRow).not.toContainText("Revoked");
      await expect(keyRow.locator("code")).toContainText("••••");
      await expect(keyRow).not.toContainText(apiKey);

      const client = createReintersectClient({
        apiKey,
        baseUrl: PUBLIC_API_BASE_URL,
      });

      try {
        const createdText = `Created through the SDK ${shortId()}`;
        const updatedText = `Updated through the SDK ${shortId()}`;

        await conversation.navigateTo({ page });

        const created = await client.replies.create({
          content: replyDocument(createdText),
          conversationId,
        });

        if (created.error) {
          throw created.error;
        }

        const reply = page.locator(`[id="reply-${created.data.id}"]`);
        await expect(reply).toContainText(createdText, { timeout: 30_000 });

        const updated = await client.replies.update({
          content: replyDocument(updatedText),
          replyId: created.data.id,
        });

        if (updated.error) {
          throw updated.error;
        }

        expect(updated.data.id).toBe(created.data.id);
        await expect(reply).toContainText(updatedText, { timeout: 30_000 });
        await expect(reply).not.toContainText(createdText);

        await page.goto("/settings/developer/api-keys");
        await expect(keyRow).toBeVisible({ timeout: 30_000 });
        await keyRow.getByRole("button", { name: `Actions for ${keyName}` }).click();
        await page.getByRole("menuitem", { name: "Revoke key" }).click();

        const revokeDialog = page.getByRole("alertdialog", { name: "Revoke API key?" });
        await expect(revokeDialog).toBeVisible();
        await revokeDialog.getByRole("button", { name: "Revoke key" }).click();
        await expect(revokeDialog).not.toBeVisible();
        await expect(keyRow).toHaveCount(0, { timeout: 30_000 });

        await page.getByRole("button", { name: "Filter: Active" }).click();
        await page.getByRole("menuitemradio", { name: /^Revoked/ }).click();
        await expect(page).toHaveURL((url) => url.searchParams.get("status") === "revoked");
        await expect(keyRow).toContainText("Revoked", { timeout: 30_000 });

        const afterRevocation = await client.identity.whoami();

        expect(afterRevocation.data).toBeNull();
        expect(afterRevocation.error).toBeInstanceOf(ReintersectApiKeyInvalidError);
        expect(afterRevocation.error?._tag).toBe("ReintersectApiKeyInvalidError");

        await keyRow.getByRole("button", { name: `Actions for ${keyName}` }).click();
        await page.getByRole("menuitem", { name: "Delete key" }).click();

        const deleteDialog = page.getByRole("alertdialog", { name: "Delete API key?" });
        await expect(deleteDialog).toBeVisible();
        await deleteDialog.getByRole("button", { name: "Delete key" }).click();
        await expect(deleteDialog).not.toBeVisible();
        await expect(keyRow).toHaveCount(0, { timeout: 30_000 });
      } finally {
        await client.close();
      }
    } finally {
      await circle.deleteCircle();
    }
  });
});

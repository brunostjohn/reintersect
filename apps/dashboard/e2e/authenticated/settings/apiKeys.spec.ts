import { expect } from "@playwright/test";
import { createReintersectClient, ReintersectApiKeyInvalidError } from "@reintersect/sdk";
import { makeCircle, makePost, shortId, test } from "$e2e/fixtures";

const PUBLIC_API_BASE_URL = process.env.BACKEND_URL ?? "http://localhost:3007";

const replyDocument = (text: string) => ({
  content: [{ content: [{ text, type: "text" }], type: "paragraph" }],
  type: "doc",
});

test.describe("Settings — API keys", () => {
  test("uses a read-write key for a live SDK reply lifecycle, then revokes it", async ({
    adminPage: page,
  }) => {
    const circle = await makeCircle({
      page,
      circleNamePrefix: "Public API journey",
    });

    try {
      const conversation = await makePost({
        page,
        circle: circle.slug,
        postTitle: "Public API journey",
        postContent: "A conversation for the public API browser journey",
      });
      const conversationId = new URL(conversation.postUrl).pathname.split("/").at(-1);

      if (!conversationId) {
        throw new Error(`Expected a conversation ID in ${conversation.postUrl}`);
      }

      const keyName = `SDK journey ${shortId()}`;

      await page.goto("/settings/developer/api-keys");
      await expect(page).toHaveURL("/settings/developer/api-keys");
      await expect(page.getByRole("heading", { name: "API Keys" })).toBeVisible();

      await page.getByRole("button", { name: "Create API key" }).click();

      const createDialog = page.getByRole("dialog", { name: "Create API key" });
      await expect(createDialog).toBeVisible();
      await createDialog.getByLabel("Key name").fill(keyName);
      await createDialog.getByRole("button", { name: "Access" }).click();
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
        .getByRole("row")
        .filter({ has: page.getByText(keyName, { exact: true }) });
      await expect(keyRow).toBeVisible({ timeout: 30_000 });
      await expect(keyRow).toContainText("Read and write");
      await expect(keyRow).toContainText("Active");
      await expect(keyRow.getByRole("cell").nth(1)).toContainText("••••••••••••");
      await expect(keyRow).not.toContainText(apiKey);

      const client = createReintersectClient({
        apiKey,
        baseUrl: PUBLIC_API_BASE_URL,
      });

      try {
        const createdText = `Created through the SDK ${shortId()}`;
        const updatedText = `Updated through the SDK ${shortId()}`;

        await page.goto(conversation.postUrl, { waitUntil: "load" });
        await expect(page).toHaveURL(conversation.postUrl);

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
        await keyRow.getByRole("button", { name: `Revoke ${keyName}` }).click();

        const revokeDialog = page.getByRole("alertdialog", { name: "Revoke API key?" });
        await expect(revokeDialog).toBeVisible();
        await revokeDialog.getByRole("button", { name: "Revoke key" }).click();
        await expect(revokeDialog).not.toBeVisible();
        await expect(keyRow).toContainText("Revoked", { timeout: 30_000 });

        const afterRevocation = await client.identity.whoami();

        expect(afterRevocation.data).toBeNull();
        expect(afterRevocation.error).toBeInstanceOf(ReintersectApiKeyInvalidError);
        expect(afterRevocation.error?._tag).toBe("ReintersectApiKeyInvalidError");
      } finally {
        await client.close();
      }
    } finally {
      await circle.deleteCircle();
    }
  });
});

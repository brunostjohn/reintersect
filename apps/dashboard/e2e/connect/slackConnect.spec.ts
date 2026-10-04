import { expect } from "@playwright/test";
import { FAKE_CONNECT_CHANNEL_NAME } from "$e2e/fakeSlack/bot";
import { DESKTOP_CONTEXT_OPTIONS } from "$e2e/fixtures/browserContext";
import {
  beginSlackInstall,
  CONNECT_DELIVERY_TIMEOUT,
  createConnectionThroughUi,
  openConnectionsPage,
  readFakeInstall,
  waitForConnectMessage,
} from "$e2e/fixtures/connect";
import { createCircle } from "$e2e/fixtures/db";
import { settlePendingServerMutations } from "$e2e/fixtures/serverMutations";
import { shortId } from "$e2e/fixtures/shortId";
import { test } from "$e2e/fixtures/users";

test.describe("Connect a circle to Slack", () => {
  test("an invite installs the Slack app into one picked channel", async ({
    adminPage,
    browser,
    workspaceActors,
  }) => {
    test.setTimeout(180_000);

    const circle = await createCircle({
      external: true,
      organizationId: workspaceActors.workspace.id,
      ownerMemberId: workspaceActors.admin.memberId,
      name: `Connect Slack ${shortId()}`,
    });
    const guestContext = await browser.newContext(DESKTOP_CONTEXT_OPTIONS);

    try {
      const { inviteToken } = await createConnectionThroughUi({
        page: adminPage,
        slug: circle.slug,
      });
      const guest = await guestContext.newPage();
      const authorizeUrl = await beginSlackInstall({ request: guest.request, inviteToken });

      await guest.goto(authorizeUrl, { waitUntil: "load" });
      await guest.waitForURL(/\/connect\/join\/[^/]+\/slack\?install=/, { timeout: 30_000 });

      const picker = guest.getByTestId("connect-channel-picker");

      await picker.locator("label").filter({ hasText: FAKE_CONNECT_CHANNEL_NAME }).click();
      await picker.getByTestId("connect-channel-picker-confirm").click();

      const done = guest.getByTestId("connect-channel-picker-done");

      await expect(done).toContainText("Connected. Go back to Slack.", { timeout: 30_000 });
      await expect(done).toContainText(`#${FAKE_CONNECT_CHANNEL_NAME}`);
      await expect(guest.getByTestId("connect-join-read-only-url")).toBeVisible();

      const notice = await waitForConnectMessage({
        description: "the channel notice is posted and pinned",
        matches: (message) =>
          message.pinned &&
          message.text.includes("This channel is now connected to") &&
          message.text.includes(circle.name),
      });

      expect(notice.username).toBeNull();
      expect(notice.thread_ts).toBeNull();

      const install = await readFakeInstall(notice.channel);

      await openConnectionsPage(adminPage, circle.slug);

      const peer = adminPage
        .getByRole("list", { name: "Connected workspaces and channels" })
        .getByRole("listitem")
        .filter({ hasText: install.teamName });

      await expect(peer).toContainText("Slack", { timeout: CONNECT_DELIVERY_TIMEOUT });
      await expect(peer).toContainText("Active");
    } finally {
      await guestContext.close();
      await settlePendingServerMutations(adminPage);
      await circle.deleteCircle();
    }
  });
});

import { expect } from "@playwright/test";
import { connectJoinPath } from "@reintersect/effect/schema/permalinkUrls";
import { DESKTOP_CONTEXT_OPTIONS } from "$e2e/fixtures/browserContext";
import {
  CONNECT_DELIVERY_TIMEOUT,
  createConnectionThroughUi,
  createPeerWorkspace,
  disconnectPeer,
  replyInConversation,
} from "$e2e/fixtures/connect";
import { createCircle, createPost } from "$e2e/fixtures/db";
import { settlePendingServerMutations } from "$e2e/fixtures/serverMutations";
import { shortId } from "$e2e/fixtures/shortId";
import { test } from "$e2e/fixtures/users";

test.describe("Connect a circle to another Reintersect workspace", () => {
  test("the peer gets a mirrored circle with history, replies flow back, and disconnect locks the copy", async ({
    adminPage,
    browser,
    playwright,
    workspaceActors,
  }) => {
    test.setTimeout(240_000);

    const circle = await createCircle({
      kind: "posts",
      external: true,
      organizationId: workspaceActors.workspace.id,
      ownerMemberId: workspaceActors.admin.memberId,
      name: `Connect Peer ${shortId()}`,
    });
    const hostPost = await createPost({
      authorMemberId: workspaceActors.admin.memberId,
      circle,
      title: `Vendor onboarding ${shortId()}`,
      content: `Kickoff notes ${shortId()}`,
    });
    const peer = await createPeerWorkspace(playwright.request);
    const peerContext = await browser.newContext({
      ...DESKTOP_CONTEXT_OPTIONS,
      storageState: peer.storageState,
    });
    const peerReply = `Thanks, we are on it ${shortId()}`;

    try {
      const { inviteToken } = await createConnectionThroughUi({
        page: adminPage,
        slug: circle.slug,
      });
      const peerPage = await peerContext.newPage();
      const reintersectJoinUrl = new URL(
        `${connectJoinPath(inviteToken)}/reintersect`,
        adminPage.url(),
      ).toString();

      await peerPage.goto(reintersectJoinUrl, { waitUntil: "load" });

      const join = peerPage.getByTestId("connect-join-reintersect");

      await expect(join).toContainText(`Connect your ${peer.workspace.name} workspace`, {
        timeout: 30_000,
      });
      await expect(join.getByLabel("Circle name")).toHaveValue(circle.name);
      await join.getByTestId("connect-join-reintersect-connect").click();
      await peerPage.waitForURL(/\/circles\/[^/]+$/, { timeout: 30_000 });

      const peerCirclePath = new URL(peerPage.url()).pathname;

      await expect(peerPage.getByTestId("externalSidebar")).toContainText(
        workspaceActors.workspace.name,
        { timeout: 30_000 },
      );

      const mirroredPreview = peerPage
        .locator("svelte=MessageBoardPostPreview")
        .filter({ hasText: hostPost.title })
        .first();

      await expect(mirroredPreview).toBeVisible({ timeout: CONNECT_DELIVERY_TIMEOUT });
      await mirroredPreview.click();
      await peerPage.waitForURL(/\/conversation\/[^/]+$/, { timeout: 30_000 });

      const mirroredAuthor = peerPage.getByTestId("postAuthor");

      await expect(mirroredAuthor).toContainText(workspaceActors.admin.name, { timeout: 30_000 });
      await expect(mirroredAuthor).toContainText(workspaceActors.workspace.name);

      await replyInConversation({ page: peerPage, content: peerReply });

      await hostPost.navigateTo({ page: adminPage });

      const hostReply = adminPage.locator('[id^="reply-"]').filter({ hasText: peerReply });

      await expect(hostReply).toBeVisible({ timeout: CONNECT_DELIVERY_TIMEOUT });
      await expect(hostReply).toContainText(peer.owner.name);
      await expect(hostReply).toContainText(peer.workspace.name);

      await disconnectPeer({ page: adminPage, slug: circle.slug, peerName: peer.workspace.name });

      await peerPage.goto(peerCirclePath, { waitUntil: "load" });
      await expect(
        peerPage.getByRole("status").filter({ hasText: "This copy is read-only." }),
      ).toBeVisible({ timeout: 30_000 });
      await expect(peerPage.getByTestId("circleComposerButton")).toHaveCount(0);

      await adminPage.goto(circle.url, { waitUntil: "load" });
      await expect(adminPage.getByTestId("circleComposerButton")).toBeVisible({
        timeout: 30_000,
      });
      await expect(
        adminPage.getByRole("status").filter({ hasText: "This copy is read-only." }),
      ).toHaveCount(0);
    } finally {
      await peerContext.close();
      await settlePendingServerMutations(adminPage);
      await peer.cleanup();
      await circle.deleteCircle();
    }
  });
});

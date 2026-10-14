import { expect } from "@playwright/test";
import { shortId } from "$e2e/fixtures";
import {
  circleChatTest as base,
  openCircleChat,
  streamMessageById,
} from "$e2e/fixtures/circleChat";
import { createChatMessages, type SeededChatMessage } from "$e2e/fixtures/circleChatMessageSeed";
import {
  createLinkShares,
  linkRow,
  linkShares,
  linkSharesToggle,
  linksList,
  seedWebLink,
} from "$e2e/fixtures/circleChatSources";
import { expectViewLoaded, filesTypePill, loadedView } from "$e2e/fixtures/circleChatViews";

const MINUTE_MS = 60_000;

interface SeededLinks {
  repeatedTitle: string;
  singleTitle: string;
  firstShare: SeededChatMessage;
  latestShareId: string;
}

const test = base.extend<{ seeded: SeededLinks }>({
  seeded: async ({ chatCircle, workspaceActors }, use) => {
    const now = Date.now();
    const organizationId = workspaceActors.workspace.id;
    const admin = workspaceActors.admin.memberId;
    const user = workspaceActors.user.memberId;
    const repeated = await seedWebLink({
      organizationId,
      title: `Pricing teardown ${shortId()}`,
      url: `https://example.com/pricing-teardown-${shortId()}`,
    });
    const single = await seedWebLink({
      organizationId,
      title: `Launch checklist ${shortId()}`,
      url: `https://example.com/launch-checklist-${shortId()}`,
    });
    const messages = await createChatMessages({
      circle: chatCircle,
      messages: [
        {
          authorMemberId: user,
          text: `Worth a read ${repeated.details.url}`,
          sentAt: new Date(now - 30 * MINUTE_MS),
        },
        {
          authorMemberId: admin,
          text: `Sharing again ${repeated.details.url}`,
          sentAt: new Date(now - 20 * MINUTE_MS),
        },
        {
          authorMemberId: admin,
          text: `Checklist is here ${single.details.url}`,
          sentAt: new Date(now - 15 * MINUTE_MS),
        },
        {
          authorMemberId: user,
          text: `Third time ${repeated.details.url}`,
          sentAt: new Date(now - 10 * MINUTE_MS),
        },
      ],
    });
    const [first, second, checklist, third] = messages;

    if (
      first === undefined ||
      second === undefined ||
      checklist === undefined ||
      third === undefined
    ) {
      throw new Error("Expected four seeded chat messages");
    }

    const shareOf = (message: SeededChatMessage) => ({
      authorMemberId: message.authorMemberId,
      messageId: message.id,
      sharedAt: message.sentAt,
    });
    const repeatedShares = await createLinkShares({
      circle: chatCircle,
      externalRef: repeated.externalRef,
      organizationId,
      shares: [shareOf(first), shareOf(second), shareOf(third)],
    });
    await createLinkShares({
      circle: chatCircle,
      externalRef: single.externalRef,
      organizationId,
      shares: [shareOf(checklist)],
    });

    const latestShareId = repeatedShares.at(-1);

    if (latestShareId === undefined) throw new Error("Expected the latest share of the link");

    await use({
      repeatedTitle: repeated.details.title,
      singleTitle: single.details.title,
      firstShare: first,
      latestShareId,
    });
    await repeated.cleanup();
    await single.cleanup();
  },
});

test.describe("Circle chat Links", () => {
  test.beforeEach(async ({ adminPage }) => {
    await adminPage.emulateMedia({ reducedMotion: "reduce" });
  });

  test("a link shared three times is one row that lists every share", async ({
    adminPage,
    chatCircle,
    seeded,
  }) => {
    await openCircleChat({ page: adminPage, circle: chatCircle, view: "files" });
    await expect(loadedView(adminPage, "files")).toHaveAttribute("data-load-state", "empty", {
      timeout: 30_000,
    });

    const links = filesTypePill(adminPage, "links");
    await links.click();
    await expect(links).toHaveAttribute("aria-pressed", "true");
    await expect(adminPage).toHaveURL((url) => url.searchParams.get("type") === "links");
    await expectViewLoaded(adminPage, "files");

    const repeated = linkRow(adminPage, seeded.repeatedTitle);
    const single = linkRow(adminPage, seeded.singleTitle);
    await expect(repeated).toHaveCount(1, { timeout: 30_000 });
    await expect(single).toHaveCount(1);
    await expect(linksList(adminPage).locator("[data-link-row]")).toHaveCount(2);
    await expect(repeated).toHaveAttribute("data-link-row", seeded.latestShareId);
    await expect(linkSharesToggle(single)).toHaveCount(0);

    const toggle = linkSharesToggle(repeated);
    await expect(toggle).toHaveText("Shared 3 times");
    await expect(toggle).toHaveAttribute("aria-expanded", "false");

    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "true");

    const shares = linkShares(repeated);
    await expect(shares.getByRole("listitem")).toHaveCount(3);
    await expect(shares.getByRole("link", { name: /^Jump to / })).toHaveCount(3);
  });

  test("jumping to a share opens the chat on that message", async ({
    adminPage,
    chatCircle,
    seeded,
  }) => {
    await adminPage.goto(`${chatCircle.url}/files?type=links`, { waitUntil: "load" });
    await expectViewLoaded(adminPage, "files");

    const repeated = linkRow(adminPage, seeded.repeatedTitle);
    await linkSharesToggle(repeated).click();
    await linkShares(repeated).locator(`a[href$="#chat-${seeded.firstShare.id}"]`).click();

    await expect(adminPage).toHaveURL(
      (url) => url.pathname === chatCircle.url && url.hash === `#chat-${seeded.firstShare.id}`,
    );
    await expect(streamMessageById(adminPage, seeded.firstShare.id)).toBeVisible({
      timeout: 30_000,
    });
  });
});

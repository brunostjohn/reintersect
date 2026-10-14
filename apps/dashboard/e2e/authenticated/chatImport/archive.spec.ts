import { expect } from "@playwright/test";
import {
  advanceChatImport,
  type SeededArchiveMessage,
  seedArchiveMessages,
  seedChatImport,
} from "$e2e/fixtures/chatImport";
import { createCircle, createPost } from "$e2e/fixtures/db";
import { shortId } from "$e2e/fixtures/shortId";
import { test } from "$e2e/fixtures/users";
import {
  observeParkStability,
  onscreenLinkHref,
  waitForRealRows,
} from "$e2e/fixtures/virtualLists";

const ARCHIVE_CHANNELS = [
  { sourceChannelId: "C_ENG", name: "eng" },
  { sourceChannelId: "C_LAUNCH", name: "launch" },
];

const ARCHIVE_PEOPLE = [
  { sourceUserId: "U_ADA", displayName: "Ada Lovelace", email: "ada@fake-slack.test" },
  { sourceUserId: "U_GRACE", displayName: "Grace Hopper", email: "grace@fake-slack.test" },
];

const calendarValue = (date: Date) =>
  [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");

const firstAtOrAfter = (messages: readonly SeededArchiveMessage[], at: number) =>
  messages.find((message) => message.createdAt >= at) ?? messages.at(-1);

test.describe("Slack archive", () => {
  test("opens at the newest message, expands a thread, filters channels and jumps to a date", async ({
    adminPage,
    workspaceActors,
  }) => {
    test.setTimeout(120_000);

    const circle = await createCircle({
      kind: "posts",
      name: `Archive ${shortId()}`,
      organizationId: workspaceActors.workspace.id,
      ownerMemberId: workspaceActors.admin.memberId,
    });
    const post = await createPost({ authorMemberId: workspaceActors.admin.memberId, circle });
    const seeded = await seedChatImport({
      orgId: workspaceActors.workspace.id,
      createdByMemberId: workspaceActors.admin.memberId,
      status: "completed",
      wizardStep: "done",
      channels: ARCHIVE_CHANNELS,
      people: ARCHIVE_PEOPLE,
      groups: [
        {
          name: circle.name,
          teamId: circle.id,
          channels: ARCHIVE_CHANNELS.map(({ sourceChannelId }) => sourceChannelId),
        },
      ],
    });

    try {
      await advanceChatImport(seeded.importId, {
        completedAt: new Date(),
        dismissedAt: new Date(),
      });
      const archive = await seedArchiveMessages({
        teamId: circle.id,
        count: 300,
        channels: ARCHIVE_CHANNELS.map(({ sourceChannelId }) => sourceChannelId),
        withThread: true,
        promotedPostId: post.id,
      });
      const newest = archive.messages.at(-1);
      const newestEng = archive.messages.findLast(
        ({ sourceChannelId }) => sourceChannelId === "C_ENG",
      );
      const newestLaunch = archive.messages.findLast(
        ({ sourceChannelId }) => sourceChannelId === "C_LAUNCH",
      );
      if (!(newest && newestEng && newestLaunch && archive.threadParent)) {
        throw new Error("The archive seed did not produce both channels and a thread");
      }

      await circle.navigateTo({ page: adminPage });

      const entry = adminPage.getByRole("link", { name: /Slack archive|Imported from Slack/ });
      await expect(entry).toContainText(`${archive.totalRows} messages`);
      await expect(entry).toContainText("#eng, #launch");

      await entry.click();
      await expect(adminPage).toHaveURL(`${circle.url}/slack`);
      await waitForRealRows(adminPage);

      await expect(adminPage.getByText(newest.text, { exact: true })).toBeInViewport();
      const conversationHref = await onscreenLinkHref(adminPage, 'a[href*="/conversation/"]');
      expect(conversationHref).toContain(post.id);

      const threadToggle = adminPage.getByRole("button", {
        name: new RegExp(`^${archive.replies.length} replies`),
      });
      await threadToggle.click();
      await expect(threadToggle).toHaveAttribute("aria-expanded", "true");
      for (const reply of archive.replies) {
        await expect(adminPage.getByText(reply.text, { exact: true })).toBeVisible();
      }

      const channelFilter = adminPage.getByRole("group", { name: "Filter by channel" });
      const launchFilter = channelFilter.getByRole("button", { name: "#launch" });
      await launchFilter.click();
      await expect(launchFilter).toHaveAttribute("aria-pressed", "true");
      await expect(adminPage.getByText(newestLaunch.text, { exact: true })).toBeVisible();
      await expect(adminPage.getByText(newestEng.text, { exact: true })).toHaveCount(0);

      await launchFilter.click();
      await expect(launchFilter).toHaveAttribute("aria-pressed", "false");
      await expect(adminPage.getByText(newestEng.text, { exact: true })).toBeVisible();

      const now = new Date();
      const jumpDay = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      const expected = firstAtOrAfter(archive.messages, jumpDay.getTime());
      if (!expected) throw new Error("The archive seed has no message to jump to");

      await adminPage.getByRole("button", { name: "Jump to date" }).click();
      await adminPage.getByRole("button", { name: "Previous" }).click();
      await adminPage
        .locator(
          `[data-bits-day][data-value="${calendarValue(jumpDay)}"]:not([data-outside-month])`,
        )
        .click();

      await expect(adminPage).toHaveURL(new RegExp(`#message-${expected.id}$`));
      const target = adminPage.locator("[data-permalink-target]");
      await expect(target).toContainText(expected.text, { timeout: 30_000 });
      await expect(target).toBeInViewport();

      const park = await observeParkStability(adminPage, {
        fraction: 0.5,
        holdMs: 4000,
        graceMs: 2000,
      });
      expect(park.shiftBursts.filter((burst) => !burst.benign)).toEqual([]);
      expect(park.oscillatingFlaps).toBe(0);
    } finally {
      await seeded.cleanup();
      await circle.deleteCircle();
    }
  });
});

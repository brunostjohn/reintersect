import { expect } from "@playwright/test";
import { m } from "@reintersect/copy/messages";
import { Array } from "effect";
import { FAKE_DISCORD_CHANNELS, FAKE_DISCORD_PEOPLE } from "$e2e/fakeDiscord/guild";
import { createCircle } from "$e2e/fixtures/db";
import {
  advanceDiscordImport,
  seedDiscordArchiveMessages,
  seedDiscordImport,
} from "$e2e/fixtures/discordImport";
import { shortId } from "$e2e/fixtures/shortId";
import { test } from "$e2e/fixtures/users";
import { waitForRealRows } from "$e2e/fixtures/virtualLists";

const { general, help } = FAKE_DISCORD_CHANNELS;

const { grace } = FAKE_DISCORD_PEOPLE;

const GRACE = "Grace Hopper";

const THREAD = { title: "Release plan", replies: 3 };

const CANNOT_LOG_IN = { title: "Cannot log in", replies: 1 };

const FORUM_POSTS = [CANNOT_LOG_IN, { title: "Dark mode please", replies: 2 }];

const repliesToggle = (count: number) => new RegExp(`^${count} repl(?:y|ies)\\b`);

test.describe("Discord archive", () => {
  test("shows forum posts with their titles, expands a thread and links an inline reply", async ({
    adminPage,
    workspaceActors,
  }) => {
    test.setTimeout(120_000);

    const circle = await createCircle({
      name: `Discord archive ${shortId()}`,
      organizationId: workspaceActors.workspace.id,
      ownerMemberId: workspaceActors.admin.memberId,
    });
    const seeded = await seedDiscordImport({
      orgId: workspaceActors.workspace.id,
      createdByMemberId: workspaceActors.admin.memberId,
      status: "completed",
      wizardStep: "done",
      channels: [
        { sourceChannelId: general, name: "general", isGeneral: true, memberSourceIds: [grace.id] },
        {
          sourceChannelId: help,
          name: "help",
          kind: "forum",
          postCount: FORUM_POSTS.length,
          categoryName: "Community",
          memberSourceIds: [grace.id],
        },
      ],
      people: [{ sourceUserId: grace.id, displayName: GRACE, username: grace.username }],
      groups: [{ name: circle.name, teamId: circle.id, channels: [general, help] }],
    });

    try {
      await advanceDiscordImport({
        importId: seeded.importId,
        patch: { completedAt: new Date(), dismissedAt: new Date() },
      });

      const archive = await seedDiscordArchiveMessages({
        teamId: circle.id,
        channels: [general],
        count: 6,
        thread: THREAD,
        forum: { channelId: help, posts: FORUM_POSTS },
        withReply: true,
      });

      if (!archive.reply) throw new Error("The archive seed did not produce an inline reply");

      await adminPage.goto(`${circle.url}/discord`, { waitUntil: "load" });
      await waitForRealRows(adminPage);

      for (const post of FORUM_POSTS) {
        await expect(adminPage.getByText(post.title, { exact: true })).toBeVisible();
        await expect(
          adminPage.getByText(`${post.title}: first post`, { exact: true }),
        ).toBeVisible();
      }

      await expect(adminPage.getByText(THREAD.title, { exact: true })).toBeVisible();

      const threadToggle = adminPage.getByRole("button", { name: repliesToggle(THREAD.replies) });

      await threadToggle.click();
      await expect(threadToggle).toHaveAttribute("aria-expanded", "true");
      for (const reply of Array.makeBy(THREAD.replies, (index) => index + 1)) {
        await expect(
          adminPage.getByText(`Reply ${reply} to ${THREAD.title}`, { exact: true }),
        ).toBeVisible();
      }

      const postToggle = adminPage.getByRole("button", {
        name: repliesToggle(CANNOT_LOG_IN.replies),
      });

      await postToggle.click();
      await expect(postToggle).toHaveAttribute("aria-expanded", "true");
      await expect(
        adminPage.getByText(`Reply 1 to ${CANNOT_LOG_IN.title}`, { exact: true }),
      ).toBeVisible();

      await expect(
        adminPage.getByRole("link", {
          name: m.chat_archive_reply_to({ name: GRACE, snippet: archive.reply.target.text }),
        }),
      ).toBeVisible();
      await expect(adminPage.getByText(archive.reply.message.text, { exact: true })).toBeVisible();
    } finally {
      await seeded.cleanup();
      await circle.deleteCircle();
    }
  });
});

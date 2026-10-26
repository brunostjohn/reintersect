import { expect } from "@playwright/test";
import { activityLinkPath, encodeActivityLinkFocus } from "@reintersect/effect/schema";
import { activityLive } from "$e2e/fixtures/activity";
import {
  listedRow,
  openActivityAt,
  paneAction,
  removedNote,
  seedMentionRow,
  selectedItemParam,
  activityAcceptanceTest as test,
} from "$e2e/fixtures/activityAcceptance";
import { conversationPane } from "$e2e/fixtures/circleSurface";
import { createMemberBrief, homeLine, openHome } from "$e2e/fixtures/home";
import { shortId } from "$e2e/fixtures/shortId";

const seedLinkedRows = test.extend<{ linked: Awaited<ReturnType<typeof seedMentionRow>> }>({
  linked: async ({ activityJobs, testUser, testUserCircle, workspaceActors }, use) => {
    const mention = await seedMentionRow({
      jobs: activityJobs,
      authorMemberId: workspaceActors.admin.memberId,
      circle: testUserCircle,
      memberId: testUser.memberId,
    });

    await seedMentionRow({
      jobs: activityJobs,
      authorMemberId: workspaceActors.admin.memberId,
      circle: testUserCircle,
      memberId: testUser.memberId,
    });
    await use(mention);
  },
});

seedLinkedRows(
  "a push link opens its row and lands on the focus message",
  async ({ linked, testUserPage }) => {
    const { conversation, message, row } = linked;
    const path = activityLinkPath({
      subjectKey: row.subjectKey,
      focus: encodeActivityLinkFocus({
        _tag: "occurrence",
        occurrenceKey: `mention:${message.id}`,
        target: message.id,
      }),
      from: "push",
    });

    await openActivityAt(testUserPage, path);

    await expect(listedRow(testUserPage, row.id)).toHaveAttribute("aria-current", "true");
    await expect.poll(() => selectedItemParam(testUserPage)).toBe(row.id);
    await expect.poll(() => new URL(testUserPage.url()).hash).toBe(`#reply-${message.id}`);

    const pane = activityLive(testUserPage, "conversation");

    await expect(pane.locator(conversationPane(testUserPage, conversation.id))).toBeVisible({
      timeout: 30_000,
    });
    await expect(pane.locator(`[data-vrow-key="${message.id}"]`)).toHaveAttribute(
      "data-permalink-target",
      "",
      { timeout: 15_000 },
    );
  },
);

seedLinkedRows("a subject-only link opens its row", async ({ linked, testUserPage }) => {
  const { conversation, row } = linked;

  await openActivityAt(
    testUserPage,
    activityLinkPath({ subjectKey: row.subjectKey, focus: null, from: "push" }),
  );

  await expect(listedRow(testUserPage, row.id)).toHaveAttribute("aria-current", "true");
  await expect.poll(() => selectedItemParam(testUserPage)).toBe(row.id);
  await expect(
    activityLive(testUserPage, "conversation").locator(
      conversationPane(testUserPage, conversation.id),
    ),
  ).toBeVisible({ timeout: 30_000 });
});

seedLinkedRows(
  "a link to a deleted row shows the removed note",
  async ({ linked, testUserPage }) => {
    const { row } = linked;

    await openActivityAt(testUserPage, `/activity?item=${row.id}`);
    await expect(listedRow(testUserPage, row.id)).toHaveAttribute("aria-current", "true");
    await paneAction(testUserPage, "Delete").click();
    await expect(listedRow(testUserPage, row.id)).toHaveCount(0);

    await openActivityAt(
      testUserPage,
      activityLinkPath({ subjectKey: row.subjectKey, focus: null, from: "push" }),
    );

    await expect(removedNote(testUserPage)).toHaveText(
      "You deleted this from Activity. It comes back when something new happens.",
    );
    await expect(listedRow(testUserPage, row.id)).toHaveCount(0);
  },
);

seedLinkedRows(
  "a Home brief citation opens its Activity row",
  async ({ linked, testUser, testUserCircle, testUserPage }) => {
    const { conversation, message, row } = linked;
    const text = `The launch review moved ${shortId()}`;
    const brief = await createMemberBrief({
      memberId: testUser.memberId,
      lines: [
        {
          text,
          circleId: testUserCircle.id,
          messageIds: [message.id],
          subjectId: conversation.id,
          subjectKind: "conversation",
        },
      ],
    });

    try {
      await openHome(testUserPage);

      const line = homeLine(testUserPage, brief.lineIds[0] ?? "");

      await line.getByRole("link", { name: text, exact: true }).click();

      await expect(testUserPage).toHaveURL(/\/activity\?/u);
      await expect.poll(() => selectedItemParam(testUserPage)).toBe(row.id);
      await expect(listedRow(testUserPage, row.id)).toHaveAttribute("aria-current", "true");
    } finally {
      await brief.deleteBrief();
    }
  },
);

import type { JSONContent } from "@tiptap/core";
import { expect, type Locator } from "@playwright/test";
import { createPost, shortId } from "$e2e/fixtures";
import {
  EFFECT_TITLE,
  EFFECT_URL,
  linkTo,
  referenceTest,
  seedWebRecord,
  stubWebResolve,
} from "$e2e/support/references";

const test = referenceTest;

const LINK_PREVIEW_WINDOW_MS = 1500;

const moveAcross = async (link: Locator) => {
  await link.hover({ position: { x: 2, y: 2 } });
  await link.hover({ position: { x: 6, y: 4 } });
};

const documentWithLink = (url: string): JSONContent => ({
  type: "doc",
  content: [
    {
      type: "paragraph",
      content: [
        { type: "text", text: "Worth a read: " },
        { type: "text", text: url, marks: [{ type: "link", attrs: { href: url } }] },
      ],
    },
  ],
});

test.describe("hovering a plain link in a published conversation", () => {
  test("shows the stored details once the record is ready", async ({
    adminPage,
    circle,
    workspaceActors,
  }) => {
    const seeded = await seedWebRecord({
      organizationId: workspaceActors.workspace.id,
      url: EFFECT_URL,
      title: EFFECT_TITLE,
    });

    try {
      await stubWebResolve(adminPage, [seeded.details]);
      const post = await createPost({
        authorMemberId: workspaceActors.admin.memberId,
        circle,
        contentJson: documentWithLink(EFFECT_URL),
      });
      await post.navigateTo({ page: adminPage });

      const link = linkTo(adminPage.getByTestId("postContent").first(), EFFECT_URL);
      await expect(link).toBeVisible();
      await moveAcross(link);

      const card = adminPage.getByRole("dialog");
      await expect(card).toBeVisible();
      await expect(card).toContainText(EFFECT_TITLE);
    } finally {
      await seeded.cleanup();
    }
  });

  test("shows nothing for a link whose page failed to load", async ({
    adminPage,
    circle,
    workspaceActors,
  }) => {
    const failedUrl = `https://unreachable.example.org/launch-${shortId()}`;
    const seeded = await seedWebRecord({
      organizationId: workspaceActors.workspace.id,
      url: failedUrl,
      title: "Launch notes",
      crawlStatus: "failed",
    });

    try {
      await stubWebResolve(adminPage, [seeded.details]);
      const post = await createPost({
        authorMemberId: workspaceActors.admin.memberId,
        circle,
        contentJson: documentWithLink(failedUrl),
      });
      await post.navigateTo({ page: adminPage });

      const link = linkTo(adminPage.getByTestId("postContent").first(), failedUrl);
      await expect(link).toBeVisible();
      await moveAcross(link);

      const card = adminPage.getByRole("dialog");
      await expect(expect(card).toBeVisible({ timeout: LINK_PREVIEW_WINDOW_MS })).rejects.toThrow();
      await expect(card).not.toBeVisible();
    } finally {
      await seeded.cleanup();
    }
  });
});

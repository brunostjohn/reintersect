import type { Locator } from "@playwright/test";
import { expect } from "@playwright/test";
import { shortId } from "$e2e/fixtures";
import { circleChatTest as base, openCircleChat } from "$e2e/fixtures/circleChat";
import { createChatMessages } from "$e2e/fixtures/circleChatMessageSeed";
import { type ChatConversation, createChatConversation } from "$e2e/fixtures/circleChatSeed";
import { createChatFiles, mediaTile } from "$e2e/fixtures/circleChatSources";
import {
  expectViewLoaded,
  fileRowById,
  filesList,
  filesTypePill,
} from "$e2e/fixtures/circleChatViews";
import { conversationPane } from "$e2e/fixtures/circleSurface";

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const IMAGE_SIZE = { width: 1200, height: 800 };

interface SeededFile {
  id: string;
  fileName: string;
}

interface SeededFiles {
  conversation: ChatConversation;
  todayPhoto: SeededFile;
  todayPdf: SeededFile;
  olderPhoto: SeededFile;
  olderPdf: SeededFile;
}

const minutesAgo = (now: number, minutes: number) => new Date(now - minutes * MINUTE_MS);

const test = base.extend<{ seeded: SeededFiles }>({
  seeded: async ({ chatCircle, workspaceActors }, use) => {
    const now = Date.now();
    const { memberId } = workspaceActors.admin;
    const conversation = await createChatConversation({
      authorMemberId: memberId,
      circle: chatCircle,
      title: `Pricing review ${shortId()}`,
    });
    const [olderPhotoMessage, olderPdfMessage, todayPhotoMessage, todayPdfMessage] =
      await createChatMessages({
        circle: chatCircle,
        messages: [
          {
            authorMemberId: memberId,
            text: `Whiteboard from the offsite ${shortId()}`,
            sentAt: new Date(now - 30 * HOUR_MS),
          },
          {
            authorMemberId: memberId,
            text: `Offsite agenda ${shortId()}`,
            sentAt: new Date(now - 30 * HOUR_MS + 2 * MINUTE_MS),
          },
          {
            authorMemberId: memberId,
            text: `Pricing page mock ${shortId()}`,
            sentAt: minutesAgo(now, 6),
          },
          {
            authorMemberId: memberId,
            conversation,
            text: `Pricing deck ${shortId()}`,
            sentAt: minutesAgo(now, 4),
          },
        ],
      });

    if (
      olderPhotoMessage === undefined ||
      olderPdfMessage === undefined ||
      todayPhotoMessage === undefined ||
      todayPdfMessage === undefined
    ) {
      throw new Error("Expected four seeded chat messages");
    }

    const seeds = [
      { message: olderPhotoMessage, fileName: `whiteboard-${shortId()}.png`, photo: true },
      { message: olderPdfMessage, fileName: `offsite-agenda-${shortId()}.pdf`, photo: false },
      { message: todayPhotoMessage, fileName: `pricing-mock-${shortId()}.png`, photo: true },
      { message: todayPdfMessage, fileName: `pricing-deck-${shortId()}.pdf`, photo: false },
    ];
    const files = await createChatFiles({
      circle: chatCircle,
      files: seeds.map(({ message, fileName, photo }) => ({
        commentId: message.id,
        fileName,
        memberId,
        mimeType: photo ? "image/png" : "application/pdf",
        sharedAt: message.sentAt,
        ...(photo ? IMAGE_SIZE : {}),
      })),
    });
    const seeded = (index: number): SeededFile => {
      const id = files.ids[index];
      const seed = seeds[index];

      if (id === undefined || seed === undefined) throw new Error("Expected a seeded file");

      return { id, fileName: seed.fileName };
    };

    await use({
      conversation,
      olderPhoto: seeded(0),
      olderPdf: seeded(1),
      todayPhoto: seeded(2),
      todayPdf: seeded(3),
    });
    await files.deleteFiles();
  },
});

const expectAbove = async (upper: Locator, lower: Locator) => {
  await expect(upper).toBeVisible();
  await expect(lower).toBeVisible();
  await expect
    .poll(async () => {
      const [upperBox, lowerBox] = await Promise.all([upper.boundingBox(), lower.boundingBox()]);

      return upperBox !== null && lowerBox !== null && upperBox.y + upperBox.height <= lowerBox.y;
    })
    .toBe(true);
};

test.describe("Circle chat Files view", () => {
  test.beforeEach(async ({ adminPage }) => {
    await adminPage.emulateMedia({ reducedMotion: "reduce" });
  });

  test("All puts each day's photos above that day's files", async ({
    adminPage,
    chatCircle,
    seeded,
  }) => {
    await openCircleChat({ page: adminPage, circle: chatCircle, view: "files" });
    await expectViewLoaded(adminPage, "files");

    await expect(filesTypePill(adminPage, "all")).toHaveAttribute("aria-pressed", "true");
    await expectAbove(
      mediaTile(adminPage, seeded.todayPhoto.id),
      fileRowById(adminPage, seeded.todayPdf.id),
    );
    await expectAbove(
      mediaTile(adminPage, seeded.olderPhoto.id),
      fileRowById(adminPage, seeded.olderPdf.id),
    );
    await expect(fileRowById(adminPage, seeded.todayPhoto.id)).toHaveCount(0);
    await expect(fileRowById(adminPage, seeded.olderPhoto.id)).toHaveCount(0);
  });

  test("Photos and videos shows only the photos", async ({ adminPage, chatCircle, seeded }) => {
    await openCircleChat({ page: adminPage, circle: chatCircle, view: "files" });
    await expectViewLoaded(adminPage, "files");

    const photos = filesTypePill(adminPage, "media");
    await photos.click();

    await expect(photos).toHaveAttribute("aria-pressed", "true");
    await expect(adminPage).toHaveURL((url) => url.searchParams.get("type") === "media");
    await expect(mediaTile(adminPage, seeded.todayPhoto.id)).toBeVisible({ timeout: 30_000 });
    await expect(mediaTile(adminPage, seeded.olderPhoto.id)).toBeVisible();
    await expect(filesList(adminPage).locator("[data-file-row]")).toHaveCount(0);
  });

  test("a file opens in the preview dialog", async ({ adminPage, chatCircle, seeded }) => {
    await openCircleChat({ page: adminPage, circle: chatCircle, view: "files" });
    await expectViewLoaded(adminPage, "files");

    await fileRowById(adminPage, seeded.olderPdf.id).locator("[data-file-open]").click();

    const preview = adminPage.getByRole("dialog", { name: seeded.olderPdf.fileName });
    await expect(preview).toBeVisible();

    await adminPage.keyboard.press("Escape");
    await expect(preview).toBeHidden();
  });

  test("a file's conversation link opens that conversation in the pane", async ({
    adminPage,
    chatCircle,
    seeded,
  }) => {
    await openCircleChat({ page: adminPage, circle: chatCircle, view: "files" });
    await expectViewLoaded(adminPage, "files");

    await fileRowById(adminPage, seeded.todayPdf.id)
      .getByRole("link", { name: seeded.conversation.title })
      .click();

    await expect(adminPage).toHaveURL(
      (url) =>
        url.pathname === `${chatCircle.url}/files` &&
        url.searchParams.get("c") === seeded.conversation.id,
    );
    await expect(conversationPane(adminPage, seeded.conversation.id)).toBeVisible({
      timeout: 30_000,
    });
  });
});

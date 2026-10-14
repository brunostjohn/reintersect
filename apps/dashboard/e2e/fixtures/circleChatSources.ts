import type { PostReplyHintCitation } from "@reintersect/effect/schema";
import { createId } from "@paralleldrive/cuid2";
import { expect, type Locator, type Page } from "@playwright/test";
import { PrismaService } from "@reintersect/database";
import { PostReplyHintCitationsSchema } from "@reintersect/effect/schema";
import { Array, Effect, Schema } from "effect";
import { waitForAppStartup } from "$e2e/fixtures/circleSurface";
import {
  deleteTestConnectorResource,
  type TestCircle,
  TestRuntime,
  writeTestConnectorResource,
} from "$e2e/fixtures/db";
import { webDetails } from "$e2e/support/references";

const SURFACE_TIMEOUT_MS = 30_000;

export interface ChatFileSeed {
  commentId: string;
  fileName: string;
  memberId: string;
  mimeType: string;
  sharedAt: Date;
  height?: number;
  width?: number;
}

interface CreateChatFilesOptions {
  circle: Pick<TestCircle, "id">;
  files: readonly ChatFileSeed[];
}

export const createChatFiles = async ({ circle, files }: CreateChatFilesOptions) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const planned = Array.map(files, (file) => ({ ...file, id: createId() }));

    yield* db.fileUpload.createMany({
      data: Array.map(planned, (file) => ({
        id: file.id,
        bucket: "e2e-fixtures",
        commentId: file.commentId,
        createdAt: file.sharedAt,
        fileName: file.fileName,
        fileSize: 24_576,
        height: file.height,
        memberId: file.memberId,
        mimeType: file.mimeType,
        objectUrl: `e2e/circle-chat/${file.fileName}`,
        status: "Uploaded" as const,
        teamId: circle.id,
        width: file.width,
      })),
    });

    const ids = Array.map(planned, ({ id }) => id);

    return {
      ids,
      deleteFiles: () =>
        db.fileUpload.deleteMany({ where: { id: { in: ids } } }).pipe(TestRuntime.runPromise),
    };
  }).pipe(TestRuntime.runPromise);

interface SeedWebLinkOptions {
  organizationId: string;
  title: string;
  url: string;
}

export const seedWebLink = async ({ organizationId, title, url }: SeedWebLinkOptions) => {
  const details = webDetails({ url, title });
  const externalRef = await writeTestConnectorResource({ details, organizationId });

  return {
    details,
    externalRef,
    cleanup: () => deleteTestConnectorResource({ externalRef, organizationId }),
  };
};

export interface LinkShareSeed {
  authorMemberId: string;
  messageId: string;
  sharedAt: Date;
}

interface CreateLinkSharesOptions {
  circle: Pick<TestCircle, "id">;
  externalRef: string;
  organizationId: string;
  shares: readonly LinkShareSeed[];
}

export const createLinkShares = async ({
  circle,
  externalRef,
  organizationId,
  shares,
}: CreateLinkSharesOptions) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    return yield* Effect.forEach(shares, (share) =>
      db.referenceOccurrence
        .create({
          data: {
            id: createId(),
            organizationId,
            provider: "Web",
            externalRef,
            sourceKind: "reply",
            sourceId: share.messageId,
            replyId: share.messageId,
            teamId: circle.id,
            authorMemberId: share.authorMemberId,
            form: "link",
            position: 0,
            createdAt: share.sharedAt,
          },
          select: { id: true },
        })
        .pipe(Effect.map(({ id }) => id)),
    );
  }).pipe(TestRuntime.runPromise);

export const getMessageReferenceShares = (messageId: string) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    return yield* db.referenceOccurrence.findMany({
      where: { replyId: messageId },
      select: { externalRef: true, form: true, provider: true, teamId: true },
    });
  }).pipe(TestRuntime.runPromise);

interface CreateReplyHintOptions {
  answer: string;
  citations: readonly PostReplyHintCitation[];
  messageId: string;
  organizationId: string;
  postId?: string;
}

export const createReplyHint = async ({
  answer,
  citations,
  messageId,
  organizationId,
  postId,
}: CreateReplyHintOptions) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const encodedCitations = yield* Schema.encode(PostReplyHintCitationsSchema)(citations);
    const hint = yield* db.postReplyHint.create({
      data: {
        id: createId(),
        organizationId,
        postId,
        replyId: messageId,
        status: "answered",
        answer,
        citations: encodedCitations,
        promptVersion: "e2e",
        modelId: "e2e",
      },
      select: { id: true },
    });

    return hint.id;
  }).pipe(TestRuntime.runPromise);

export const getPostPromotedAt = (postId: string) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const post = yield* db.teamMessageBoardPost.findUniqueOrThrow({
      where: { id: postId },
      select: { promotedAt: true },
    });

    return post.promotedAt;
  }).pipe(TestRuntime.runPromise);

export const mediaTile = (page: Page, fileId: string) =>
  page.locator(`[data-circle-chat-view="files"] [data-media-tile="${fileId}"]`);

export const linksList = (page: Page) =>
  page.locator('[data-circle-chat-view="files"] [data-links-list]');

export const linkRow = (page: Page, title: string) =>
  linksList(page).locator("[data-link-row]").filter({ hasText: title });

export const linkSharesToggle = (row: Locator) => row.locator("[data-link-shares-toggle]");

export const linkShares = (row: Locator) => row.locator("[data-link-shares]");

export const chatHint = (scope: Page | Locator, messageId: string) =>
  scope.locator(`[data-chat-hint="${messageId}"]`);

export const appLog = (page: Page) => page.locator("[data-app-log]");

export const appLogScreen = (page: Page) => appLog(page).locator("[data-app-log-screen]");

export const appLogRows = (page: Page) => appLog(page).locator("[data-app-log-row]");

export const appLogRow = (page: Page, text: string) => appLogRows(page).filter({ hasText: text });

export const appLogEmpty = (page: Page) => appLog(page).locator("[data-app-log-empty]");

interface OpenAppLogOptions {
  page: Page;
  circle: Pick<TestCircle, "url">;
}

export const openAppLog = async ({ page, circle }: OpenAppLogOptions) => {
  const url = `${circle.url}/app-streams`;

  await page.goto(url, { waitUntil: "load" });
  await expect(page).toHaveURL(url);
  await expect(page.locator('[data-circle-chat-shell="apps"]')).toBeVisible({
    timeout: SURFACE_TIMEOUT_MS,
  });
  await expect(appLog(page)).toBeVisible({ timeout: SURFACE_TIMEOUT_MS });
  await waitForAppStartup(page);
};

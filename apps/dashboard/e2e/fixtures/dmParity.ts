import type { DmPairMemberIds } from "$e2e/fixtures/dmSeed";
import { expect, type Locator, type Page } from "@playwright/test";
import { PrismaService } from "@reintersect/database";
import { Effect } from "effect";
import { waitForAppStartup } from "$e2e/fixtures/circleSurface";
import { TestRuntime } from "$e2e/fixtures/db";
import { dmChat } from "$e2e/fixtures/dmExtras";
import { dmMessageById, dmThread } from "$e2e/fixtures/messages";

const SURFACE_TIMEOUT_MS = 30_000;
const ROW_MEASURE_TIMEOUT_MS = 1000;
const MENU_ATTEMPT_TIMEOUT_MS = 2000;
const MENU_OPEN_TIMEOUT_MS = 15_000;

export const dmChatComposer = (page: Page, partnerId: string) =>
  dmChat(page, partnerId).locator("[data-chat-composer]");

interface OpenDmOptions {
  page: Page;
  partnerId: string;
}

export const openDm = async ({ page, partnerId }: OpenDmOptions) => {
  await page.goto(`/people/${partnerId}`, { waitUntil: "load" });
  await expect(page).toHaveURL(`/people/${partnerId}`);
  await expect(dmChatComposer(page, partnerId).getByRole("textbox")).toBeEditable({
    timeout: SURFACE_TIMEOUT_MS,
  });
  await waitForAppStartup(page);
};

export const dmRow = (page: Page, messageId: string) =>
  dmThread(page).locator(`[data-chat-row="${messageId}"]`);

interface DmRowOnScreenOptions {
  page: Page;
  messageId: string;
}

export const dmRowOnScreen = async ({ page, messageId }: DmRowOnScreenOptions) => {
  const message = dmMessageById(page, messageId);

  if ((await message.count()) === 0) return false;

  const [row, thread] = await Promise.all([
    message.boundingBox({ timeout: ROW_MEASURE_TIMEOUT_MS }),
    dmThread(page).boundingBox({ timeout: ROW_MEASURE_TIMEOUT_MS }),
  ]);

  if (row === null || thread === null) return false;

  return row.y < thread.y + thread.height && row.y + row.height > thread.y;
};

interface OpenSubmenuOptions {
  page: Page;
  trigger: Locator;
  item: Locator;
}

export const openSubmenu = async ({ page, trigger, item }: OpenSubmenuOptions) => {
  await expect(async () => {
    await trigger.hover();
    if (!(await item.isVisible())) await page.keyboard.press("ArrowRight");

    await expect(item).toBeVisible({ timeout: MENU_ATTEMPT_TIMEOUT_MS });
  }).toPass({ timeout: MENU_OPEN_TIMEOUT_MS });
};

export const getDmMessage = (messageId: string) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    return yield* db.memberChatMessage.findUniqueOrThrow({
      where: { id: messageId },
      select: { fromMemberId: true, toMemberId: true, replyToMessageId: true },
    });
  }).pipe(TestRuntime.runPromise);

interface FindFollowUpOptions {
  memberId: string;
  messageId: string;
}

export const findFollowUp = ({ memberId, messageId }: FindFollowUpOptions) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    return yield* db.followUp.findFirst({
      where: { memberId, dmMessageId: messageId },
      select: {
        id: true,
        dueAt: true,
        kind: true,
        partnerMemberId: true,
        status: true,
      },
    });
  }).pipe(TestRuntime.runPromise);

const pairWhere = ([left, right]: DmPairMemberIds) => ({
  OR: [
    { memberAId: left, memberBId: right },
    { memberAId: right, memberBId: left },
  ],
});

export const getDmPairState = (memberIds: DmPairMemberIds) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    return yield* db.dmPairState.findFirst({
      where: pairWhere(memberIds),
      select: { agreedAt: true, agreedClearedAt: true },
    });
  }).pipe(TestRuntime.runPromise);

export const deleteDmPairState = (memberIds: DmPairMemberIds) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    yield* db.dmPairState.deleteMany({ where: pairWhere(memberIds) });
  }).pipe(TestRuntime.runPromise);

interface FindDmMoveRequestOptions {
  requesterMemberId: string;
  title: string;
}

export const findDmMoveRequest = ({ requesterMemberId, title }: FindDmMoveRequestOptions) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    return yield* db.dmMoveRequest.findFirst({
      where: { requesterMemberId, title },
      select: { id: true, messageIds: true, postId: true, status: true, teamId: true },
    });
  }).pipe(TestRuntime.runPromise);

export const getMovedConversation = (postId: string) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    return yield* db.teamMessageBoardPost.findUniqueOrThrow({
      where: { id: postId },
      select: {
        teamId: true,
        comments: { orderBy: { createdAt: "asc" }, select: { authorId: true, saidAt: true } },
      },
    });
  }).pipe(TestRuntime.runPromise);

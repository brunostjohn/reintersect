import type { Page } from "@playwright/test";
import { expect } from "@playwright/test";
import { PrismaService } from "@reintersect/database";
import { Effect } from "effect";
import { awaitServerMutations, shortId, type TestCircle } from "$e2e/fixtures";
import { circleChatTest as test } from "$e2e/fixtures/circleChat";
import { createChatConversation, createCircleStatus } from "$e2e/fixtures/circleChatSeed";
import { TestRuntime } from "$e2e/fixtures/db";

const SETTINGS_TIMEOUT_MS = 30_000;

interface CircleStatusLookup {
  circle: Pick<TestCircle, "id">;
  label: string;
}

const storedStatus = ({ circle, label }: CircleStatusLookup) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    return yield* db.circleStatus.findFirst({
      where: { teamId: circle.id, label },
      select: { id: true, phase: true, state: true },
    });
  }).pipe(TestRuntime.runPromise);

const storedStatusById = (statusId: string) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    return yield* db.circleStatus.findUniqueOrThrow({
      where: { id: statusId },
      select: { label: true, state: true },
    });
  }).pipe(TestRuntime.runPromise);

const cardStatusId = (conversationId: string) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const card = yield* db.conversationCard.findUniqueOrThrow({
      where: { id: conversationId },
      select: { circleStatusId: true },
    });

    return card.circleStatusId;
  }).pipe(TestRuntime.runPromise);

const openCircleStatuses = async (page: Page, circle: Pick<TestCircle, "slug">) => {
  await page.goto(`/settings/circle/${circle.slug}/statuses`, { waitUntil: "load" });
  await expect(page.locator('[data-status-phase="doing"]')).toBeVisible({
    timeout: SETTINGS_TIMEOUT_MS,
  });
};

test.describe("Circle settings: statuses", () => {
  test("a member adds a status under a step, renames it and removes it", async ({
    adminPage,
    chatCircle,
  }) => {
    const label = `Waiting on legal ${shortId()}`;
    const renamed = `With legal ${shortId()}`;
    const doing = adminPage.locator('[data-status-phase="doing"]');

    await openCircleStatuses(adminPage, chatCircle);
    await doing.getByRole("button", { name: "New status in Doing", exact: true }).click();

    const editor = doing.locator("[data-new-status-editor]");
    await expect(editor).toBeVisible();
    await editor.getByRole("textbox", { name: "New status name", exact: true }).fill(label);
    await editor.getByRole("button", { name: "Save", exact: true }).click();
    await expect(editor).toHaveCount(0);

    const statuses = doing.getByRole("list", { name: "This circle's Doing statuses", exact: true });
    await expect(statuses.getByRole("textbox", { name: "Status name", exact: true })).toHaveValue(
      label,
    );

    await awaitServerMutations(adminPage);
    await expect
      .poll(() => storedStatus({ circle: chatCircle, label }))
      .toMatchObject({ phase: "doing", state: "active" });

    const created = await storedStatus({ circle: chatCircle, label });
    if (created === null) throw new Error("Expected the new status to be stored");

    const row = doing.locator(`[data-circle-status="${created.id}"]`);
    const name = row.getByRole("textbox", { name: "Status name", exact: true });
    await name.fill(renamed);
    await name.press("Enter");
    await expect(name).toHaveValue(renamed);

    await awaitServerMutations(adminPage);
    await expect
      .poll(() => storedStatusById(created.id))
      .toEqual({ label: renamed, state: "active" });

    await row.getByRole("button", { name: `Remove ${renamed}`, exact: true }).click();

    const dialog = adminPage.getByRole("alertdialog");
    await expect(dialog).toContainText(`Remove ${renamed}?`);
    await dialog.getByRole("button", { name: "Remove", exact: true }).click();
    await expect(dialog).toBeHidden();
    await expect(row).toHaveCount(0);

    await awaitServerMutations(adminPage);
    await expect.poll(async () => (await storedStatusById(created.id)).state).toBe("removed");
  });

  test("removing a status clears it from the conversations that had it", async ({
    adminPage,
    chatCircle,
    workspaceActors,
  }) => {
    const status = await createCircleStatus({
      circle: chatCircle,
      phase: "doing",
      label: `In review ${shortId()}`,
    });
    const conversation = await createChatConversation({
      authorMemberId: workspaceActors.admin.memberId,
      circle: chatCircle,
      card: { phase: "doing", circleStatusId: status.id },
    });
    expect(await cardStatusId(conversation.id)).toBe(status.id);

    await openCircleStatuses(adminPage, chatCircle);

    const row = adminPage.locator(`[data-circle-status="${status.id}"]`);
    await expect(row.getByRole("textbox", { name: "Status name", exact: true })).toHaveValue(
      status.label,
    );
    await row.getByRole("button", { name: `Remove ${status.label}`, exact: true }).click();
    await adminPage
      .getByRole("alertdialog")
      .getByRole("button", { name: "Remove", exact: true })
      .click();
    await expect(row).toHaveCount(0);

    await awaitServerMutations(adminPage);
    await expect.poll(() => cardStatusId(conversation.id)).toBeNull();
    expect((await storedStatusById(status.id)).state).toBe("removed");
  });
});

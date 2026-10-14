import { expect } from "@playwright/test";
import { Array } from "effect";
import { createCircle, dmMessageById, shortId, type TestCircle } from "$e2e/fixtures";
import {
  circleChatTest as base,
  openChatMessageMenu,
  paneMessage,
  paneOf,
} from "$e2e/fixtures/circleChat";
import {
  dmMoveBar,
  dmMoveDialog,
  dmMoveLink,
  dmMoveRequestRow,
  dmSelectedRows,
  expectDmMoveRequestState,
} from "$e2e/fixtures/dmExtras";
import { dmRow, findDmMoveRequest, getMovedConversation, openDm } from "$e2e/fixtures/dmParity";
import { createDmThread } from "$e2e/fixtures/dmSeed";

const TEST_TIMEOUT_MS = 120_000;
const PANE_TIMEOUT_MS = 30_000;

const test = base.extend<{ sharedCircle: TestCircle }>({
  sharedCircle: async ({ testUser, workspaceActors }, use) => {
    const circle = await createCircle({
      members: [{ memberId: testUser.memberId }],
      name: `Offsite planning ${shortId()}`,
      organizationId: workspaceActors.workspace.id,
      ownerMemberId: workspaceActors.admin.memberId,
    });

    await use(circle);
    await circle.deleteCircle();
  },
});

test.describe("Moving direct messages to a circle", () => {
  test("a move waits for the other person's approval, then opens as a conversation in the circle", async ({
    adminPage,
    sharedCircle,
    testUser,
    testUserPage,
    workspaceActors,
  }) => {
    test.setTimeout(TEST_TIMEOUT_MS);

    const admin = workspaceActors.admin.memberId;
    const partner = testUser.memberId;
    const title = `Offsite dates ${shortId()}`;
    const seeded = await createDmThread({
      memberIds: [admin, partner],
      messages: [
        { fromMemberId: partner, text: `Which weekend works for the offsite ${shortId()}` },
        { fromMemberId: admin, text: `The second weekend of May ${shortId()}` },
        { fromMemberId: partner, text: `Booking the venue for then ${shortId()}` },
      ],
    });
    const [first, , last] = seeded;

    if (first === undefined || last === undefined) throw new Error("Expected the seeded DM");

    await adminPage.emulateMedia({ reducedMotion: "reduce" });
    await openDm({ page: adminPage, partnerId: partner });

    const menu = await openChatMessageMenu({
      page: adminPage,
      message: dmMessageById(adminPage, first.id),
      text: first.text,
    });
    await menu.getByRole("menuitem", { name: "Move to a circle", exact: true }).click();
    await expect(dmMoveBar(adminPage)).toBeVisible();

    await dmRow(adminPage, last.id).click();
    await expect(dmSelectedRows(adminPage)).toHaveCount(seeded.length);
    await dmMoveBar(adminPage)
      .getByRole("button", { name: `Move ${seeded.length} messages`, exact: true })
      .click();

    const dialog = adminPage.getByRole("dialog", { name: "Move to a circle" });
    await expect(dmMoveDialog(adminPage)).toHaveAttribute("data-dm-move-dialog", "ready");
    await dialog.getByRole("radio", { name: sharedCircle.name }).click();
    await dialog.getByLabel("Conversation title", { exact: true }).fill(title);
    await dialog.getByRole("button", { name: "Send for approval", exact: true }).click();
    await expect(dialog).toBeHidden();
    await expect(dmMoveBar(adminPage)).toHaveCount(0);

    await expect
      .poll(async () => (await findDmMoveRequest({ requesterMemberId: admin, title }))?.status, {
        message: "the move request is saved, waiting for approval",
      })
      .toBe("pending");

    const request = await findDmMoveRequest({ requesterMemberId: admin, title });

    if (request === null) throw new Error("Expected the move request");

    expect(request).toMatchObject({
      teamId: sharedCircle.id,
      messageIds: Array.map(seeded, ({ id }) => id),
    });
    await expectDmMoveRequestState(dmMoveRequestRow(adminPage, request.id), "waiting");

    await openDm({ page: testUserPage, partnerId: admin });

    const incoming = dmMoveRequestRow(testUserPage, request.id);
    await expectDmMoveRequestState(incoming, "needsYou");
    await incoming.getByRole("button", { name: "Approve", exact: true }).click();

    await expectDmMoveRequestState(incoming, "moved");
    await expectDmMoveRequestState(dmMoveRequestRow(adminPage, request.id), "moved");

    const approved = await findDmMoveRequest({ requesterMemberId: admin, title });

    if (approved === null || approved.status !== "approved" || approved.postId === null) {
      throw new Error("Expected an approved move with its conversation");
    }

    const moved = await getMovedConversation(approved.postId);
    expect(moved.teamId).toBe(sharedCircle.id);
    expect(moved.comments).toHaveLength(seeded.length);
    expect(Array.every(moved.comments, ({ saidAt }) => saidAt !== null)).toBe(true);

    await dmMoveLink(testUserPage, request.id)
      .getByRole("link", { name: "Open conversation", exact: true })
      .click();

    await expect(testUserPage).toHaveURL(`${sharedCircle.url}/conversation/${approved.postId}`);

    const pane = paneOf(testUserPage, { id: approved.postId, title });
    await expect(pane).toBeVisible({ timeout: PANE_TIMEOUT_MS });
    await expect(paneMessage(pane, first.text)).toBeVisible();
  });
});

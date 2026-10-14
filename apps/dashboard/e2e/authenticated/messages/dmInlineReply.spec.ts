import { expect } from "@playwright/test";
import { Array } from "effect";
import { dmMessage, dmMessageById, dmMessageId, shortId } from "$e2e/fixtures";
import {
  clickMessageToolbarButton,
  composerReplyChip,
  messageReplyJump,
  sendChatMessage,
  circleChatTest as test,
} from "$e2e/fixtures/circleChat";
import { dmChatComposer, dmRowOnScreen, getDmMessage, openDm } from "$e2e/fixtures/dmParity";
import { createDmThread } from "$e2e/fixtures/dmSeed";

const FILLER_COUNT = 40;

test.describe("Direct message inline replies", () => {
  test("a reply from the hover bar shows the message it answers, for both people", async ({
    adminPage,
    testUser,
    testUserPage,
    workspaceActors,
  }) => {
    const admin = workspaceActors.admin.memberId;
    const partner = testUser.memberId;
    const answer = `Sending it after lunch ${shortId()}`;
    const [question] = await createDmThread({
      memberIds: [admin, partner],
      messages: [{ fromMemberId: partner, text: `Can you send the offsite budget ${shortId()}` }],
    });

    if (question === undefined) throw new Error("Expected the seeded question");

    await openDm({ page: testUserPage, partnerId: admin });
    await openDm({ page: adminPage, partnerId: partner });

    const composer = dmChatComposer(adminPage, partner);

    await clickMessageToolbarButton({
      message: dmMessageById(adminPage, question.id),
      name: "Reply",
    });
    await expect(composerReplyChip(composer)).toBeVisible();

    await sendChatMessage({ composer, text: answer });

    const sent = dmMessage(adminPage, answer);
    await expect(sent).toBeVisible();
    await expect(messageReplyJump(sent, question.id)).toBeVisible();
    await expect(composerReplyChip(composer)).toHaveCount(0);

    const answerId = await dmMessageId(sent);
    const received = dmMessageById(testUserPage, answerId);
    await expect(received).toContainText(answer);
    await expect(messageReplyJump(received, question.id)).toBeVisible();

    expect(await getDmMessage(answerId)).toMatchObject({
      fromMemberId: admin,
      toMemberId: partner,
      replyToMessageId: question.id,
    });
  });

  test("the reply line jumps back to a message that has scrolled out of view", async ({
    adminPage,
    testUser,
    workspaceActors,
  }) => {
    const admin = workspaceActors.admin.memberId;
    const partner = testUser.memberId;
    const fillers = Array.makeBy(FILLER_COUNT, (index) => ({
      fromMemberId: index % 2 === 0 ? admin : partner,
      text: `Logistics note ${index} ${shortId()}`,
    }));
    const seeded = await createDmThread({
      memberIds: [admin, partner],
      messages: [
        { fromMemberId: partner, text: `Which venue did we pick ${shortId()}` },
        ...fillers,
        { fromMemberId: admin, text: `The one by the river ${shortId()}`, replyToIndex: 0 },
      ],
    });
    const [question] = seeded;
    const reply = seeded.at(-1);

    if (question === undefined || reply === undefined) throw new Error("Expected the seeded DM");

    await adminPage.emulateMedia({ reducedMotion: "reduce" });
    await openDm({ page: adminPage, partnerId: partner });

    const replyRow = dmMessageById(adminPage, reply.id);
    await expect(replyRow).toBeVisible();
    await expect
      .poll(() => dmRowOnScreen({ page: adminPage, messageId: question.id }), {
        message: "the question starts out of view, above the newest messages",
      })
      .toBe(false);

    await messageReplyJump(replyRow, question.id).click();

    await expect
      .poll(() => dmRowOnScreen({ page: adminPage, messageId: question.id }), {
        message: "the jump brings the question into view",
      })
      .toBe(true);
  });
});

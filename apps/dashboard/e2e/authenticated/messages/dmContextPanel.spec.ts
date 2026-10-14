import type { DmPairMemberIds } from "$e2e/fixtures/dmSeed";
import { expect } from "@playwright/test";
import { Duration } from "effect";
import { createCircle, shortId, type TestCircle } from "$e2e/fixtures";
import { circleChatTest as base } from "$e2e/fixtures/circleChat";
import { createChatConversation } from "$e2e/fixtures/circleChatSeed";
import {
  dmAgreedCard,
  dmContextPromises,
  dmContextSection,
  dmContextToggle,
  dmWaitingChip,
  openDmContextPanel,
} from "$e2e/fixtures/dmExtras";
import { createDmPairState, createMemberPromise } from "$e2e/fixtures/dmExtrasSeed";
import { deleteDmPairState, getDmPairState, openDm } from "$e2e/fixtures/dmParity";
import { createDmThread } from "$e2e/fixtures/dmSeed";

const PROMISE_DUE_IN = Duration.days(2);

interface DmContextFixtures {
  dmPair: DmPairMemberIds;
  sharedCircle: TestCircle;
}

const test = base.extend<DmContextFixtures>({
  dmPair: async ({ testUser, workspaceActors }, use) => {
    const pair = [workspaceActors.admin.memberId, testUser.memberId] as const;

    await use(pair);
    await deleteDmPairState(pair);
  },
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

test.describe("Direct message context", () => {
  test("the panel shows the circles you share, conversations waiting on you and their promises", async ({
    adminPage,
    sharedCircle,
    testUser,
    workspaceActors,
  }) => {
    const admin = workspaceActors.admin.memberId;
    const partner = testUser.memberId;
    const [promised] = await createDmThread({
      memberIds: [admin, partner],
      messages: [{ fromMemberId: partner, text: `I'll send the venue shortlist ${shortId()}` }],
    });

    if (promised === undefined) throw new Error("Expected the seeded promise message");

    const promise = await createMemberPromise({
      counterpartMemberIds: [admin],
      dmMessageId: promised.id,
      dueAt: new Date(Date.now() + Duration.toMillis(PROMISE_DUE_IN)),
      organizationId: workspaceActors.workspace.id,
      ownerMemberId: partner,
      text: `Send the venue shortlist ${shortId()}`,
    });
    const waiting = await createChatConversation({
      authorMemberId: partner,
      circle: sharedCircle,
      title: `Catering headcount ${shortId()}`,
      card: { phase: "waiting", waitingOnMemberIds: [admin] },
    });

    await adminPage.emulateMedia({ reducedMotion: "reduce" });
    await openDm({ page: adminPage, partnerId: partner });

    const panel = await openDmContextPanel({ page: adminPage, partnerMemberId: partner });

    await expect(dmContextSection(panel, "circles")).toContainText(sharedCircle.name);
    await expect(dmContextSection(panel, "waiting")).toContainText(waiting.title);
    await expect(dmContextPromises(panel, "theirs")).toContainText(promise.text);

    await dmContextToggle(adminPage).click();
    await expect(dmContextToggle(adminPage)).toHaveAttribute("aria-pressed", "false");
    await expect(panel).toBeHidden();
  });

  test("the header says who owes a reply and the Agreed card holds what was agreed until dismissed", async ({
    adminPage,
    dmPair,
    testUser,
    workspaceActors,
  }) => {
    const admin = workspaceActors.admin.memberId;
    const partner = testUser.memberId;
    const statement = `Book the riverside venue for the offsite ${shortId()}`;
    const [proposal, acceptance, question] = await createDmThread({
      memberIds: dmPair,
      messages: [
        { fromMemberId: partner, text: `Let's book the riverside venue ${shortId()}` },
        { fromMemberId: admin, text: `Agreed, let's do it ${shortId()}` },
        { fromMemberId: partner, text: `Can you send the deposit form today ${shortId()}` },
      ],
    });

    if (proposal === undefined || acceptance === undefined || question === undefined) {
      throw new Error("Expected the seeded DM");
    }

    await createDmPairState({
      memberIds: dmPair,
      organizationId: workspaceActors.workspace.id,
      agreed: {
        statement,
        messageId: acceptance.id,
        evidenceMessageIds: [proposal.id, acceptance.id],
      },
      waiting: { onMemberIds: [admin], evidenceMessageIds: [question.id] },
    });

    await adminPage.emulateMedia({ reducedMotion: "reduce" });
    await openDm({ page: adminPage, partnerId: partner });

    const chip = dmWaitingChip(adminPage);
    await expect(chip).toHaveAttribute("data-phase", "waiting");
    await expect(chip).toContainText("Waiting on you");

    const agreed = dmAgreedCard(adminPage);
    await expect(agreed).toContainText(statement);

    await agreed.getByRole("button", { name: "Dismiss", exact: true }).click();
    await expect(agreed).toHaveCount(0);
    await expect
      .poll(async () => (await getDmPairState(dmPair))?.agreedClearedAt ?? null, {
        message: "dismissing clears Agreed for the pair on the server",
      })
      .not.toBeNull();
    await expect(chip).toContainText("Waiting on you");
  });
});

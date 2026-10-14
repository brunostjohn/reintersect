import type { Page } from "@playwright/test";
import { expect } from "@playwright/test";
import { Duration } from "effect";
import { shortId } from "$e2e/fixtures";
import { circleChatTest as test } from "$e2e/fixtures/circleChat";
import { dmPromiseChip, expectDmPromiseChipState } from "$e2e/fixtures/dmExtras";
import { createMemberPromise } from "$e2e/fixtures/dmExtrasSeed";
import { openDm } from "$e2e/fixtures/dmParity";
import { createDmThread } from "$e2e/fixtures/dmSeed";

const PROMISE_DUE_IN = Duration.days(2);

type PromiseAction = "Mark done" | "Drop";

interface ChoosePromiseActionOptions {
  page: Page;
  promiseId: string;
  action: PromiseAction;
}

const choosePromiseAction = async ({ page, promiseId, action }: ChoosePromiseActionOptions) => {
  const menu = page.getByRole("menu");

  await dmPromiseChip(page, promiseId).click();
  await menu.getByRole("menuitem", { name: action, exact: true }).click();
  await expect(menu).toHaveCount(0);
};

interface SeedOwnPromiseOptions {
  adminMemberId: string;
  organizationId: string;
  partnerMemberId: string;
}

const seedOwnPromise = async ({
  adminMemberId,
  organizationId,
  partnerMemberId,
}: SeedOwnPromiseOptions) => {
  const [message] = await createDmThread({
    memberIds: [adminMemberId, partnerMemberId],
    messages: [{ fromMemberId: adminMemberId, text: `I'll send the deck by Friday ${shortId()}` }],
  });

  if (message === undefined) throw new Error("Expected the seeded promise message");

  return createMemberPromise({
    counterpartMemberIds: [partnerMemberId],
    dmMessageId: message.id,
    dueAt: new Date(Date.now() + Duration.toMillis(PROMISE_DUE_IN)),
    organizationId,
    ownerMemberId: adminMemberId,
    text: `Send the deck by Friday ${shortId()}`,
  });
};

test.describe("Promises in a direct message", () => {
  test("marking your promise done from its chip closes it for both people", async ({
    adminPage,
    testUser,
    testUserPage,
    workspaceActors,
  }) => {
    const promise = await seedOwnPromise({
      adminMemberId: workspaceActors.admin.memberId,
      organizationId: workspaceActors.workspace.id,
      partnerMemberId: testUser.memberId,
    });

    await openDm({ page: testUserPage, partnerId: workspaceActors.admin.memberId });
    await openDm({ page: adminPage, partnerId: testUser.memberId });

    const own = dmPromiseChip(adminPage, promise.id);
    const theirs = dmPromiseChip(testUserPage, promise.id);
    await expectDmPromiseChipState(own, "open");
    await expectDmPromiseChipState(theirs, "open");

    await choosePromiseAction({ page: adminPage, promiseId: promise.id, action: "Mark done" });

    await expectDmPromiseChipState(own, "done");
    await expect(theirs).toHaveCount(0);
    expect(await promise.getStatus()).toEqual({ status: "done" });
  });

  test("dropping your promise from its chip drops it on the server", async ({
    adminPage,
    testUser,
    workspaceActors,
  }) => {
    const promise = await seedOwnPromise({
      adminMemberId: workspaceActors.admin.memberId,
      organizationId: workspaceActors.workspace.id,
      partnerMemberId: testUser.memberId,
    });

    await openDm({ page: adminPage, partnerId: testUser.memberId });

    const own = dmPromiseChip(adminPage, promise.id);
    await expectDmPromiseChipState(own, "open");

    await choosePromiseAction({ page: adminPage, promiseId: promise.id, action: "Drop" });

    await expectDmPromiseChipState(own, "dropped");
    await expect
      .poll(() => promise.getStatus(), { message: "the promise is dropped on the server" })
      .toEqual({ status: "dropped" });
  });
});

import type { MemberPresenceOverride } from "@reintersect/effect/schema";
import { expect, type Locator, type Page } from "@playwright/test";
import { PrismaService } from "@reintersect/database";
import {
  memberPresence,
  memberPresenceSelect,
  updateMemberPresenceMany,
} from "@reintersect/database/turnState";
import { Effect } from "effect";
import { circleChatTest, openMenuFrom } from "$e2e/fixtures/circleChat";
import { createChatMessages } from "$e2e/fixtures/circleChatMessageSeed";
import { waitForAppStartup } from "$e2e/fixtures/circleSurface";
import { createCircle, type TestCircle, TestRuntime } from "$e2e/fixtures/db";

const SUBMENU_ATTEMPT_TIMEOUT_MS = 2000;
const SUBMENU_OPEN_TIMEOUT_MS = 15_000;
const HOVER_CARD_ATTEMPT_TIMEOUT_MS = 2500;
const HOVER_CARD_OPEN_TIMEOUT_MS = 20_000;
const STARTUP_TIMEOUT_MS = 30_000;

export type AvailabilityChoice = "online" | MemberPresenceOverride;

interface TestUserCircleFixtures {
  testUserCircle: TestCircle;
}

export const testUserCircleTest = circleChatTest.extend<TestUserCircleFixtures>({
  testUserCircle: async ({ testUser, workspaceActors }, use) => {
    const circle = await createCircle({
      members: [{ memberId: workspaceActors.user.memberId }, { memberId: testUser.memberId }],
      organizationId: workspaceActors.workspace.id,
      ownerMemberId: workspaceActors.admin.memberId,
    });
    await use(circle);
    await circle.deleteCircle();
  },
});

interface SeedChatLineOptions {
  authorMemberId: string;
  circle: Pick<TestCircle, "id">;
  text: string;
}

export const seedChatLine = async ({ authorMemberId, circle, text }: SeedChatLineOptions) => {
  const [message] = await createChatMessages({ circle, messages: [{ authorMemberId, text }] });

  if (message === undefined) throw new Error("Expected the seeded chat message");

  return message;
};

export const openAppHome = async (page: Page) => {
  await page.goto("/", { waitUntil: "load" });
  await expect(page.locator('[data-sidebar="footer"]')).toBeVisible({
    timeout: STARTUP_TIMEOUT_MS,
  });
  await waitForAppStartup(page);
};

interface PersonName {
  firstName: string;
  lastName: string;
}

export const memberDisplayName = ({ firstName, lastName }: PersonName) =>
  `${firstName} ${lastName}`;

export const accountMenuButton = (page: Page, name: string) =>
  page.locator('[data-sidebar="footer"]').getByRole("button", { name });

export const ownPresenceDot = (page: Page) =>
  page.locator('[data-sidebar="footer"] [data-presence-dot]');

export const dmPartnerPresenceDot = (page: Page) =>
  page.getByTestId("dmPartner").locator("[data-presence-dot]");

interface AccountMenuOptions {
  page: Page;
  name: string;
}

export const openAccountMenu = ({ page, name }: AccountMenuOptions) =>
  openMenuFrom({ page, trigger: accountMenuButton(page, name) });

interface OpenSubmenuOptions {
  trigger: Locator;
  item: Locator;
}

const openSubmenu = async ({ trigger, item }: OpenSubmenuOptions) => {
  await expect(async () => {
    if (!(await item.isVisible())) await trigger.click({ timeout: SUBMENU_ATTEMPT_TIMEOUT_MS });

    await expect(item).toBeVisible({ timeout: SUBMENU_ATTEMPT_TIMEOUT_MS });
  }).toPass({ timeout: SUBMENU_OPEN_TIMEOUT_MS });
};

interface ChooseAvailabilityOptions extends AccountMenuOptions {
  choice: AvailabilityChoice;
}

export const chooseAvailability = async ({ page, name, choice }: ChooseAvailabilityOptions) => {
  const item = page.locator(`[data-presence-choice="${choice}"]`);
  const untilTurnedOff = page.locator('[data-status-duration="forever"]');

  await openAccountMenu({ page, name });
  await openSubmenu({ trigger: page.locator("[data-presence-menu]"), item });

  if (choice === "online") {
    await item.click();
  } else {
    await openSubmenu({ trigger: item, item: untilTurnedOff });
    await untilTurnedOff.click();
  }

  await expect(page.getByRole("menu")).toHaveCount(0);
};

export const statusDialog = (page: Page) =>
  page.getByRole("alertdialog", { name: "Set a status", exact: true });

export const openStatusDialog = async ({ page, name }: AccountMenuOptions) => {
  const dialog = statusDialog(page);

  await openAccountMenu({ page, name });
  await page.locator("[data-custom-status-row]").click();
  await expect(dialog).toBeVisible();

  return dialog;
};

export const memberHoverCard = (page: Page, memberId: string) =>
  page.locator(`[data-member-card="${memberId}"]`);

interface OpenMemberHoverCardOptions {
  page: Page;
  trigger: Locator;
  memberId: string;
}

export const openMemberHoverCard = async ({
  page,
  trigger,
  memberId,
}: OpenMemberHoverCardOptions) => {
  const card = memberHoverCard(page, memberId);

  await expect(async () => {
    await page.mouse.move(0, 0);
    await trigger.hover();
    await expect(card).toBeVisible({ timeout: HOVER_CARD_ATTEMPT_TIMEOUT_MS });
  }).toPass({ timeout: HOVER_CARD_OPEN_TIMEOUT_MS });

  return card;
};

export const getMemberStatus = (memberId: string) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const member = yield* db.member.findUniqueOrThrow({
      where: { id: memberId },
      select: memberPresenceSelect,
    });
    const {
      presenceOverride,
      presenceOverrideUntil,
      customStatusEmoji,
      customStatusText,
      customStatusUntil,
    } = memberPresence(member);

    return {
      presenceOverride,
      presenceOverrideUntil,
      customStatusEmoji,
      customStatusText,
      customStatusUntil,
    };
  }).pipe(TestRuntime.runPromise);

interface SetMemberCustomStatusOptions {
  memberId: string;
  emoji: string;
  text: string;
}

export const setMemberCustomStatus = ({ memberId, emoji, text }: SetMemberCustomStatusOptions) =>
  updateMemberPresenceMany({
    memberIds: [memberId],
    data: { customStatusEmoji: emoji, customStatusText: text, customStatusUntil: null },
  }).pipe(TestRuntime.runPromise);

export const getMemberProfileCard = (memberId: string) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    return yield* db.memberProfile.findUnique({
      where: { memberId },
      select: { bio: true, links: true },
    });
  }).pipe(TestRuntime.runPromise);

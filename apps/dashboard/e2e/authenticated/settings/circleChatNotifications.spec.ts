import type { Page } from "@playwright/test";
import type { ChatNotificationMode } from "@reintersect/database/generatedClient";
import { expect } from "@playwright/test";
import { PrismaService } from "@reintersect/database";
import { Effect } from "effect";
import { awaitServerMutations, type TestCircle } from "$e2e/fixtures";
import { circleChatTest as test } from "$e2e/fixtures/circleChat";
import { TestRuntime } from "$e2e/fixtures/db";

const SETTINGS_TIMEOUT_MS = 30_000;

interface ChatNotificationReader {
  circle: Pick<TestCircle, "id">;
  memberId: string;
}

const chatNotificationMode = ({ circle, memberId }: ChatNotificationReader) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const membership = yield* db.teamMember.findUniqueOrThrow({
      where: { teamId_memberId: { teamId: circle.id, memberId } },
      select: { chatNotificationMode: true },
    });

    return membership.chatNotificationMode;
  }).pipe(TestRuntime.runPromise);

const modeChoice = (page: Page, mode: ChatNotificationMode) =>
  page.locator(`#circle-chat-notification-mode-${mode}`);

const openCircleNotifications = async (page: Page, circle: Pick<TestCircle, "slug">) => {
  await page.goto(`/settings/circle/${circle.slug}/notifications`, { waitUntil: "load" });
  await expect(page.getByRole("radiogroup", { name: "Notify me about", exact: true })).toBeVisible({
    timeout: SETTINGS_TIMEOUT_MS,
  });
};

test.describe("Circle settings: chat notifications", () => {
  test("a member picks Mentions only and it sticks across a reload", async ({
    userPage,
    chatCircle,
    workspaceActors,
  }) => {
    const reader = { circle: chatCircle, memberId: workspaceActors.user.memberId };

    expect(await chatNotificationMode(reader)).toBe("conversations");

    await openCircleNotifications(userPage, chatCircle);
    await expect(modeChoice(userPage, "conversations")).toHaveAttribute("aria-checked", "true");

    await modeChoice(userPage, "mentions").click();
    await expect(modeChoice(userPage, "mentions")).toHaveAttribute("aria-checked", "true");
    await expect(modeChoice(userPage, "conversations")).toHaveAttribute("aria-checked", "false");

    await awaitServerMutations(userPage);
    await expect.poll(() => chatNotificationMode(reader)).toBe("mentions");

    await openCircleNotifications(userPage, chatCircle);
    await expect(modeChoice(userPage, "mentions")).toHaveAttribute("aria-checked", "true");
  });
});

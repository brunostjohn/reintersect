import { createId } from "@paralleldrive/cuid2";
import { expect, type Locator, type Page } from "@playwright/test";
import { PrismaService } from "@reintersect/database";
import {
  type ActivityItemState,
  type ActivityReason,
  ActivityReasonEntriesSchema,
  type ActivitySubjectKind,
  type ActivityTier,
  type ActivityVerb,
  activitySubjectKey,
} from "@reintersect/effect/schema";
import { Effect, Schema } from "effect";
import { waitForAppStartup } from "$e2e/fixtures/circleSurface";
import { TestRuntime } from "$e2e/fixtures/db";
import { shortId } from "$e2e/fixtures/shortId";

export type ActivityTab = "needsYou" | "worthKnowing";

interface CreateActivityItemOptions {
  memberId: string;
  reason: ActivityReason;
  subjectId: string;
  subjectKind: ActivitySubjectKind;
  circleId?: string;
  doneAt?: Date;
  postId?: string;
  reasonActorMemberId?: string;
  reasonAt?: Date;
  state?: ActivityItemState;
  target?: string;
  tier?: ActivityTier;
  title?: string;
  titleByMachine?: boolean;
  urgency?: number;
  verb?: ActivityVerb;
}

export const createActivityItem = async ({
  memberId,
  reason,
  subjectId,
  subjectKind,
  circleId,
  doneAt,
  postId,
  reasonActorMemberId,
  reasonAt = new Date(),
  state = "new",
  target,
  tier = "needsYou",
  title = `E2E activity ${shortId()}`,
  titleByMachine = false,
  urgency = 0,
  verb,
}: CreateActivityItemOptions) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const sourceKey = `e2e:${createId()}`;
    const reasons = yield* Schema.encode(ActivityReasonEntriesSchema)([
      {
        reason,
        tier,
        actorId: reasonActorMemberId ?? null,
        at: reasonAt.getTime(),
        sourceKey,
        target: target ?? null,
        verb: verb ?? null,
      },
    ]);
    const item = yield* db.activityItem.create({
      data: {
        id: createId(),
        memberId,
        subjectKey: activitySubjectKey(subjectKind, subjectId),
        subjectKind,
        subjectId,
        circleId,
        postId,
        title,
        titleByMachine,
        tier,
        reason,
        reasonActorId: reasonActorMemberId,
        reasonAt,
        reasons,
        sourceKeys: [sourceKey],
        primaryVerb: verb,
        target,
        urgency,
        state,
        doneAt,
        lastEventAt: reasonAt,
      },
    });

    return {
      deleteItem: () =>
        db.activityItem.deleteMany({ where: { id: item.id } }).pipe(TestRuntime.runPromise),
      getState: () =>
        db.activityItem
          .findUniqueOrThrow({ where: { id: item.id }, select: { state: true, doneAt: true } })
          .pipe(TestRuntime.runPromise),
      id: item.id,
      subjectKey: item.subjectKey,
      title,
    };
  }).pipe(TestRuntime.runPromise);

interface FindActivityItemOptions {
  memberId: string;
  subjectKind: ActivitySubjectKind;
  subjectId: string;
}

export const findActivityItem = ({ memberId, subjectKind, subjectId }: FindActivityItemOptions) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    return yield* db.activityItem.findUnique({
      where: {
        memberId_subjectKey: { memberId, subjectKey: activitySubjectKey(subjectKind, subjectId) },
      },
      select: { id: true, reason: true, state: true, tier: true },
    });
  }).pipe(TestRuntime.runPromise);

export const activitySurface = (page: Page) => page.locator("[data-activity]");

interface OpenActivityOptions {
  page: Page;
  tab?: ActivityTab;
  itemId?: string;
}

export const openActivity = async ({ page, tab = "needsYou", itemId }: OpenActivityOptions) => {
  const query = new URLSearchParams({ tab, ...(itemId === undefined ? {} : { item: itemId }) });

  await page.goto(`/activity?${query.toString()}`, { waitUntil: "load" });
  await expect(activitySurface(page)).toBeVisible({ timeout: 30_000 });
  await waitForAppStartup(page);
};

export const activityTab = (page: Page, tab: ActivityTab) =>
  activitySurface(page).locator(`[data-activity-tab="${tab}"]`);

export const activityList = (page: Page, tab: ActivityTab) =>
  activitySurface(page).locator(`[data-activity-list="${tab}"]`);

export const activityRow = (page: Page, itemId: string) =>
  activitySurface(page).locator(`[data-activity-list] [data-activity-row="${itemId}"]`);

export const activityRowTitle = (row: Locator) => row.locator("[data-row-title]");

export const activityRowReason = (row: Locator) => row.locator("[data-row-reason-text]");

export const activityPreview = (page: Page, itemId: string) =>
  activitySurface(page).locator(`[data-activity-preview="${itemId}"]`);

export const activityLive = (page: Page, kind: "conversation" | "dm" | "agent") =>
  activitySurface(page).locator(`[data-activity-live="${kind}"]`);

export const activityActions = (page: Page) =>
  activitySurface(page)
    .locator("[data-activity-actions]")
    .filter({ has: page.getByRole("button") });

export const activityReasonLine = (page: Page) =>
  activitySurface(page).locator("[data-activity-reason]:visible");

export const sidebarActivityLink = (page: Page) =>
  page.locator('[data-sidebar="menu-button"][href^="/activity"]');

export const sidebarActivityBadge = (page: Page) =>
  page
    .locator('[data-sidebar="menu-item"]')
    .filter({ has: sidebarActivityLink(page) })
    .locator('[data-sidebar="menu-badge"]');

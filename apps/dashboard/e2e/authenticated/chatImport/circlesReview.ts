import type { Page, ViewportSize } from "@playwright/test";
import { expect } from "@playwright/test";
import { Array, Duration } from "effect";
import { DESKTOP_CONTEXT_OPTIONS, DESKTOP_VIEWPORT } from "$e2e/fixtures/browserContext";
import {
  createChatImportWorkspace,
  type SeedChatImportChannel,
  type SeedChatImportGroup,
  seedChatImport,
} from "$e2e/fixtures/chatImport";
import { createCircle } from "$e2e/fixtures/db";
import { test as base } from "$e2e/fixtures/users";
import { circlesNav, expectAppStarted } from "./circlesWorkbench";

const CIRCLES_STEP_URL = "/onboarding/slack?from=settings&step=circles";

const WORKBENCH_TIMEOUT = 30_000;

const PLATFORM_CHANNEL_COUNT = 40;

const EVERYONE = ["U_ADA", "U_GRACE", "U_LINUS", "U_MARGARET"];

const ENGINEERS = ["U_ADA", "U_LINUS"];

const DESIGNERS = ["U_GRACE", "U_MARGARET"];

const SUPPORT_TEAM = ["U_GRACE", "U_LINUS"];

const daysAgo = (days: number) => new Date(Date.now() - Duration.toMillis(Duration.days(days)));

const PLATFORM_CHANNELS = Array.makeBy(PLATFORM_CHANNEL_COUNT, (index): SeedChatImportChannel => {
  const number = String(index + 1).padStart(2, "0");

  return {
    sourceChannelId: `C_PLATFORM_${number}`,
    name: `platform-${number}`,
    memberSourceIds: ENGINEERS,
  };
});

const REVIEW_CHANNELS: readonly SeedChatImportChannel[] = [
  { sourceChannelId: "C_GENERAL", name: "general", isGeneral: true, memberSourceIds: EVERYONE },
  ...PLATFORM_CHANNELS,
  { sourceChannelId: "C_DESIGN", name: "design", memberSourceIds: DESIGNERS },
  { sourceChannelId: "C_BRAND", name: "brand", memberSourceIds: DESIGNERS },
  { sourceChannelId: "C_SUPPORT", name: "support", memberSourceIds: SUPPORT_TEAM },
  {
    sourceChannelId: "C_HELP_DESK",
    name: "help-desk",
    memberSourceIds: SUPPORT_TEAM,
    evidence: {
      recentMessageCount: 0,
      sampledMessageCount: 0,
      botMessageCount: 0,
      humanAuthorCount: 0,
      activityCoveredSince: daysAgo(120),
    },
  },
  { sourceChannelId: "C_OLD_LAUNCH", name: "old-launch", isArchived: true, skipReason: "archived" },
  {
    sourceChannelId: "C_DEPLOYS",
    name: "deploys",
    memberSourceIds: ["U_LINUS"],
    skipReason: "botFeed",
    evidence: {
      recentMessageCount: 12,
      sampledMessageCount: 12,
      botMessageCount: 12,
      humanAuthorCount: 0,
      botNames: ["GitHub Actions", "Vercel"],
      newestMessageAt: daysAgo(1),
      activityCoveredSince: daysAgo(120),
    },
  },
  {
    sourceChannelId: "C_OPS_ALERTS",
    name: "ops-alerts",
    memberSourceIds: ENGINEERS,
    skipReason: "botFeed",
    evidence: {
      recentMessageCount: 24,
      sampledMessageCount: 24,
      botMessageCount: 14,
      humanAuthorCount: 2,
      botNames: ["PagerDuty"],
      newestMessageAt: daysAgo(1),
      activityCoveredSince: daysAgo(120),
    },
  },
  {
    sourceChannelId: "C_BOOK_CLUB",
    name: "book-club",
    memberSourceIds: DESIGNERS,
    skipReason: "inactive",
    evidence: {
      recentMessageCount: 0,
      sampledMessageCount: 0,
      botMessageCount: 0,
      humanAuthorCount: 0,
      newestMessageAt: daysAgo(200),
      activityCoveredSince: daysAgo(120),
    },
  },
];

const PROPOSED_CIRCLES: readonly SeedChatImportGroup[] = [
  {
    name: "Platform",
    confirmed: false,
    channels: Array.map(PLATFORM_CHANNELS, ({ sourceChannelId }) => sourceChannelId),
  },
  { name: "Design", confirmed: false, channels: ["C_DESIGN", "C_BRAND"] },
  { name: "Support", confirmed: false, channels: ["C_SUPPORT", "C_HELP_DESK"] },
];

interface CirclesReview {
  readonly page: Page;
  readonly workspaceId: string;
}

interface CirclesReviewFixtures {
  circlesReview: CirclesReview;
}

interface CirclesReviewOptions {
  reviewViewport: ViewportSize;
}

export const test = base.extend<CirclesReviewFixtures & CirclesReviewOptions>({
  reviewViewport: [DESKTOP_VIEWPORT, { option: true }],
  circlesReview: async ({ browser, playwright, reviewViewport }, use) => {
    const fixture = await createChatImportWorkspace({ apiRequest: playwright.request });
    const context = await browser.newContext({
      ...DESKTOP_CONTEXT_OPTIONS,
      viewport: reviewViewport,
      storageState: fixture.storageState,
    });

    try {
      const general = await createCircle({
        name: "General",
        slug: "general",
        organizationId: fixture.workspace.id,
        ownerMemberId: fixture.owner.memberId,
        visibility: "public",
      });

      await seedChatImport({
        orgId: fixture.workspace.id,
        createdByMemberId: fixture.owner.memberId,
        wizardStep: "circles",
        channels: REVIEW_CHANNELS,
        groups: [
          {
            name: general.name,
            isGeneral: true,
            confirmed: false,
            teamId: general.id,
            channels: ["C_GENERAL"],
          },
          ...PROPOSED_CIRCLES,
        ],
      });

      const page = await context.newPage();

      await page.goto(CIRCLES_STEP_URL, { waitUntil: "load" });
      await expectAppStarted(page);
      await expect(circlesNav(page)).toBeVisible({ timeout: WORKBENCH_TIMEOUT });

      await use({ page, workspaceId: fixture.workspace.id });
    } finally {
      await context.close();
      await fixture.cleanup();
    }
  },
});

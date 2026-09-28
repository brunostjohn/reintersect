import type { Page } from "@playwright/test";
import { expect } from "@playwright/test";
import { DESKTOP_CONTEXT_OPTIONS } from "$e2e/fixtures/browserContext";
import { waitForCircleSidebar } from "$e2e/fixtures/circles";
import { createCircle } from "$e2e/fixtures/db";
import {
  advanceSlackImport,
  createSlackImportWorkspace,
  readSlackImport,
  seedSlackImport,
} from "$e2e/fixtures/slackImport";
import { test } from "$e2e/fixtures/users";

const EXPORT_ZIP = "e2e/assets/slack-export-small.zip";

const TITLES = {
  awaitingExport: "Bring your Slack history",
  uploading: "Uploading your Slack export",
  inspecting: "Reading your export",
  importing: "Adding your conversations",
  files: "Bringing files over",
  done: "Your Slack history is here",
  failed: "The import stopped",
};

const WORKING_TITLES = [TITLES.uploading, TITLES.inspecting, TITLES.importing, TITLES.files];

const NOT_SLACK_EXPORT_LINE =
  "That file isn't a Slack export. Download the export zip from Slack and try again.";

const EXPORT_CHANNELS = [
  { slackChannelId: "C_GENERAL", name: "general", isGeneral: true },
  { slackChannelId: "C_ENGINEERING", name: "engineering" },
  {
    slackChannelId: "C_INCIDENT_AUG",
    name: "incident-2026-08-20-payments",
    isArchived: true,
    memberSlackIds: ["U_ADA", "U_GRACE"],
    decision: "fold" as const,
  },
];

const EXPORT_PEOPLE = [
  { slackUserId: "U_ADA", displayName: "Ada Lovelace", email: "ada@fake-slack.test" },
  { slackUserId: "U_GRACE", displayName: "Grace Hopper", email: "grace@fake-slack.test" },
];

const homeCard = (page: Page) => page.getByTestId("slackImportHomeCard");

const homeCardTitle = (page: Page) => page.locator("#slack-import-home-title");

test.describe("Slack import Home card", () => {
  test("uploads an export, follows it through the import and dismisses it", async ({
    browser,
    playwright,
  }) => {
    test.setTimeout(240_000);

    const fixture = await createSlackImportWorkspace({ apiRequest: playwright.request });
    const context = await browser.newContext({
      ...DESKTOP_CONTEXT_OPTIONS,
      storageState: fixture.storageState,
    });

    try {
      const [company, engineering] = await Promise.all([
        createCircle({
          name: "Company",
          organizationId: fixture.workspace.id,
          ownerMemberId: fixture.owner.memberId,
          visibility: "public",
        }),
        createCircle({
          name: "Engineering",
          organizationId: fixture.workspace.id,
          ownerMemberId: fixture.owner.memberId,
          visibility: "public",
        }),
      ]);
      const seeded = await seedSlackImport({
        orgId: fixture.workspace.id,
        createdByMemberId: fixture.owner.memberId,
        wizardStep: "export",
        channels: EXPORT_CHANNELS,
        people: EXPORT_PEOPLE,
        groups: [
          { name: company.name, teamId: company.id, channels: ["C_GENERAL"] },
          {
            name: engineering.name,
            teamId: engineering.id,
            channels: ["C_ENGINEERING", "C_INCIDENT_AUG"],
          },
        ],
      });
      await advanceSlackImport(seeded.importId, {
        peopleConfirmedAt: new Date(),
        optionsConfirmedAt: new Date(),
        extrasStatus: "skipped",
      });

      const page = await context.newPage();
      await page.goto("/", { waitUntil: "load" });
      await waitForCircleSidebar(page);

      await expect(homeCardTitle(page)).toHaveText(TITLES.awaitingExport, { timeout: 30_000 });
      await homeCard(page).locator('input[type="file"][accept=".zip"]').setInputFiles(EXPORT_ZIP);

      const seen = new Set<string>();
      await expect
        .poll(
          async () => {
            const title = (await homeCardTitle(page).textContent())?.trim() ?? "";
            seen.add(title);
            return title;
          },
          { timeout: 180_000, intervals: [100] },
        )
        .toBe(TITLES.done);
      expect(WORKING_TITLES.some((title) => seen.has(title))).toBe(true);

      await expect(homeCard(page)).toContainText(/\d+ messages/);
      await expect(homeCard(page)).toContainText("1 channel became a single conversation.", {
        timeout: 60_000,
      });
      await expect(homeCard(page).getByRole("link", { name: /Engineering/ })).toBeVisible();

      const imported = await readSlackImport(fixture.workspace.id);
      const foldedChannel = imported.groups
        .flatMap((group) => group.channels)
        .find((channel) => channel.decision === "fold");
      expect(foldedChannel?.name).toBe("incident-2026-08-20-payments");
      expect(foldedChannel?.foldSkipReason).toBeNull();
      expect(foldedChannel?.foldedPostId).not.toBeNull();
      expect(imported.channelsFolded).toBe(1);

      await page.getByRole("button", { name: "Hide Slack import" }).click();
      await expect(homeCardTitle(page)).toBeHidden({ timeout: 15_000 });
      await expect
        .poll(async () => (await readSlackImport(fixture.workspace.id)).dismissedAt)
        .not.toBeNull();
    } finally {
      await context.close();
      await fixture.cleanup();
    }
  });

  test("shows each import stage from the synced import row", async ({ browser, playwright }) => {
    const fixture = await createSlackImportWorkspace({ apiRequest: playwright.request });
    const context = await browser.newContext({
      ...DESKTOP_CONTEXT_OPTIONS,
      storageState: fixture.storageState,
    });

    try {
      const engineering = await createCircle({
        name: "Engineering",
        organizationId: fixture.workspace.id,
        ownerMemberId: fixture.owner.memberId,
        visibility: "public",
      });
      const seeded = await seedSlackImport({
        orgId: fixture.workspace.id,
        createdByMemberId: fixture.owner.memberId,
        wizardStep: "export",
        channels: [{ slackChannelId: "C_ENGINEERING", name: "engineering" }],
        groups: [{ name: engineering.name, teamId: engineering.id, channels: ["C_ENGINEERING"] }],
      });

      const page = await context.newPage();
      await page.goto("/", { waitUntil: "load" });
      await waitForCircleSidebar(page);
      await expect(homeCardTitle(page)).toHaveText(TITLES.awaitingExport, { timeout: 30_000 });

      await advanceSlackImport(seeded.importId, {
        exportParts: {
          create: {
            objectKey: `e2e/slack/${seeded.importId}/part-1.zip`,
            fileName: "slack-export.zip",
            sizeBytes: 1198,
            status: "inspecting",
            uploadedAt: new Date(),
          },
        },
      });
      await expect(homeCardTitle(page)).toHaveText(TITLES.inspecting);
      await expect(homeCard(page)).toContainText("Reading 1 export file…");

      await advanceSlackImport(seeded.importId, {
        messagesStatus: "running",
        messagesImported: 1204,
        threadsImported: 38,
        exportParts: { updateMany: { where: {}, data: { status: "importing" } } },
      });
      await expect(homeCardTitle(page)).toHaveText(TITLES.importing);
      await expect(homeCard(page)).toContainText("1,204 messages and 38 threads so far…");

      await advanceSlackImport(seeded.importId, {
        messagesStatus: "completed",
        filesStatus: "running",
        filesTotal: 40,
        filesDownloaded: 12,
        groups: { updateMany: { where: {}, data: { promotionCompletedAt: new Date() } } },
        exportParts: { updateMany: { where: {}, data: { status: "imported" } } },
      });
      await expect(homeCardTitle(page)).toHaveText(TITLES.files);
      await expect(homeCard(page)).toContainText("12 of 40 files.");
      await expect(
        homeCard(page).getByRole("progressbar", { name: "Files brought over" }),
      ).toBeVisible();

      await advanceSlackImport(seeded.importId, {
        status: "completed",
        activeOrganizationId: null,
        filesStatus: "completed",
        filesDownloaded: 40,
        customEmojiImported: 120,
        customEmojiSkipped: 3,
        dmMessagesImported: 40,
        dmConversationsImported: 6,
        completedAt: new Date(),
      });
      await expect(homeCardTitle(page)).toHaveText(TITLES.done);
      await expect(homeCard(page)).toContainText(
        "1,204 messages and 120 custom emoji are in your workspace.",
      );
      await expect(homeCard(page)).toContainText(
        "40 direct messages in 6 conversations brought over.",
      );
      await expect(homeCard(page)).toContainText("40 files brought over.");
      await expect(homeCard(page)).toContainText("3 emoji stayed behind.");
    } finally {
      await context.close();
      await fixture.cleanup();
    }
  });

  test("explains an upload that is not a Slack export", async ({ browser, playwright }) => {
    const fixture = await createSlackImportWorkspace({ apiRequest: playwright.request });
    const context = await browser.newContext({
      ...DESKTOP_CONTEXT_OPTIONS,
      storageState: fixture.storageState,
    });

    try {
      const seeded = await seedSlackImport({
        orgId: fixture.workspace.id,
        createdByMemberId: fixture.owner.memberId,
        status: "failed",
        wizardStep: "export",
        channels: [{ slackChannelId: "C_GENERAL", name: "general", isGeneral: true }],
      });
      await advanceSlackImport(seeded.importId, {
        failedStage: "export",
        failureCode: "exportInvalid",
      });

      const page = await context.newPage();
      await page.goto("/", { waitUntil: "load" });
      await waitForCircleSidebar(page);

      await expect(homeCardTitle(page)).toHaveText(TITLES.failed, { timeout: 30_000 });
      await expect(homeCard(page).getByRole("alert")).toContainText(NOT_SLACK_EXPORT_LINE);
      await expect(homeCard(page).getByRole("alert")).toContainText(
        "Your circles and invites stay as they are.",
      );
      await expect(homeCard(page).getByRole("button", { name: "Try again" })).toBeVisible();
    } finally {
      await context.close();
      await fixture.cleanup();
    }
  });
});

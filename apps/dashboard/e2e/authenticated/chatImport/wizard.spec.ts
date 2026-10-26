import { expect } from "@playwright/test";
import { fakeSlackPosts } from "$e2e/fakeSlack/server";
import { DESKTOP_CONTEXT_OPTIONS } from "$e2e/fixtures/browserContext";
import {
  advanceChatImport,
  createChatImportWorkspace,
  readChatImport,
  readChatImportForUser,
  seedChatImport,
} from "$e2e/fixtures/chatImport";
import {
  completeProfileSetup,
  expectOnboardingStep,
  loginAsBareUser,
  skipOnboardingStep,
} from "$e2e/fixtures/onboarding";
import { awaitServerMutations } from "$e2e/fixtures/serverMutations";
import { shortId } from "$e2e/fixtures/shortId";
import { test } from "$e2e/fixtures/users";
import {
  bringBackButton,
  channelList,
  channelOptions,
  channelRow,
  chooseMenuItem,
  circleOption,
  circlesNav,
  createCirclesButton,
  destinationOption,
  expectAppStarted,
  holdingChannels,
  holdingTotal,
  pickFromSubmenu,
  summaryCount,
  undoToast,
  workbenchNotice,
} from "./circlesWorkbench";

const PROPOSAL_TIMEOUT = 90_000;

const PROPOSAL_SYNC_TIMEOUT = 15_000;

const SUGGESTION_TIMEOUT = 60_000;

const RECONNECT_NOTICE_TIMEOUT = 30_000;

const CIRCLES_CREATION_TIMEOUT = 60_000;

const EMOJI_IMPORT_TIMEOUT = 60_000;

const CREATING_CIRCLES_LINE = "Creating your circles…";

const CIRCLES_SAVED_LINE = "Your circle choices are saved.";

const CIRCLES_SET_UP_LINE =
  "Your circles are set up. Change them any time in each circle's settings.";

const RECONNECT_LINE =
  "Reintersect needs one more Slack permission to see which channels are still active.";

const CIRCLES_STEP_URL = "/onboarding/slack?from=settings&step=circles";

const FEED_SUGGESTION = "Found 1 more app feed while you were reviewing.";

const UNNAMED_NOTE = "Name every circle to continue.";

test.describe("Slack import wizard", () => {
  test("connects Slack, shapes circles, invites people, announces and defers the export", async ({
    browser,
  }) => {
    test.setTimeout(300_000);

    const marker = shortId();
    const { page, context, email } = await loginAsBareUser(
      browser,
      `owner-${marker}@${shortId()}.test`,
    );

    try {
      await completeProfileSetup({ page, firstName: "Slack", lastName: "Founder" });
      await expect(page).toHaveURL(/\/onboarding\/workspace/, { timeout: 30_000 });
      await page.getByLabel("Your workspace's name").fill(`E2E Slack ${marker}`);
      await page.getByRole("button", { name: "Continue" }).click();
      await expect(page).toHaveURL("/onboarding/domain", { timeout: 30_000 });
      await skipOnboardingStep(page, "/onboarding/import");
      await page.getByRole("link", { name: /^Slack/ }).click();
      await expect(page).toHaveURL(/\/onboarding\/slack/, { timeout: 30_000 });

      await page.getByRole("button", { name: "Start from Slack" }).click();

      await expect(page.getByRole("heading", { name: "Choose your circles" })).toBeVisible({
        timeout: PROPOSAL_TIMEOUT,
      });
      await expect(page).toHaveURL(/\/onboarding\/slack\?step=circles/);
      await expectAppStarted(page);
      await expect(circlesNav(page)).toBeVisible({ timeout: PROPOSAL_TIMEOUT });
      await expect(circlesNav(page).getByRole("option")).toHaveText(
        [
          /General/,
          /Deploys/,
          /Design/,
          /Engineering/,
          /Incident 2026 02/,
          /Incidents/,
          /New circle/,
          /Full history/,
          /Stays in Slack/,
        ],
        { timeout: PROPOSAL_SYNC_TIMEOUT },
      );
      await expect(page.getByText(/10 channels\s+become/)).toBeVisible();
      await expect(summaryCount(page, "5 circles")).toBeVisible();
      await expect(summaryCount(page, "1 channel imports full history")).toBeVisible();
      await expect(summaryCount(page, "3 stay in Slack")).toBeVisible();
      await expect(createCirclesButton(page, 5)).toBeEnabled();

      await circleOption(page, "Incidents").click();
      await expect(channelList(page, "Incidents").getByRole("listitem")).toHaveText([/#incidents/]);

      await summaryCount(page, "1 channel imports full history").click();
      await expect(page.getByRole("heading", { name: /^Full history/ })).toBeVisible();
      await expect(
        channelList(page, "Full history").getByRole("button", { name: /^Incidents/ }),
      ).toBeVisible();
      await expect(channelRow(page, "incident-2026-01")).toContainText(
        "Short-lived incident channel",
      );

      await destinationOption(page, "Stays in Slack").click();

      const staying = channelList(page, "Stays in Slack").getByRole("listitem");

      await expect(staying).toHaveText([
        /Archived in Slack\s*1/,
        /#old-launch/,
        /App feeds\s*1/,
        /#github[\s\S]*Messages from github/i,
        /No messages in \d+ days\s*1/,
        /#book-club[\s\S]*No messages since/,
      ]);
      await expect(channelRow(page, "old-launch")).not.toContainText("Archived in Slack");

      const feedSuggestion = workbenchNotice(page, FEED_SUGGESTION);

      await expect(feedSuggestion).toBeVisible({ timeout: SUGGESTION_TIMEOUT });
      await expect(page.getByText(/inactive channels? turned up/)).toHaveCount(0);
      await expect(page.getByText(/People write in/)).toHaveCount(0);
      await feedSuggestion.getByRole("button", { name: "Leave them in Slack" }).click();
      await expect(feedSuggestion).toHaveCount(0);
      await expect(undoToast(page, "1 channel stays in Slack.")).toBeVisible();
      await expect(circleOption(page, "Deploys")).toHaveCount(0);
      await expect(staying).toHaveText([
        /Archived in Slack\s*1/,
        /#old-launch/,
        /App feeds\s*2/,
        /#deploys[\s\S]*Messages from GitHub Actions and Vercel/,
        /#github[\s\S]*Messages from github/i,
        /No messages in \d+ days\s*1/,
        /#book-club[\s\S]*No messages since/,
      ]);
      await expect(destinationOption(page, "Stays in Slack")).toHaveAccessibleName(holdingTotal(4));
      await expect(destinationOption(page, "Full history")).toHaveAccessibleName(holdingTotal(1));
      await expect(createCirclesButton(page, 4)).toBeEnabled();

      await circleOption(page, "Engineering").click();

      const circleName = page.getByRole("textbox", { name: "Circle name" });

      await circleName.fill("");
      await expect(page.getByText(UNNAMED_NOTE)).toBeVisible();
      await expect(createCirclesButton(page, 4)).toBeDisabled();
      await circleName.fill("Platform");
      await expect(page.getByText(UNNAMED_NOTE)).toHaveCount(0);
      await expect(createCirclesButton(page, 4)).toBeEnabled();
      await expect(circleOption(page, "Platform")).toHaveAttribute("aria-selected", "true");
      await expect(circleOption(page, "Engineering")).toHaveCount(0);

      await circleOption(page, "Design").click();
      await channelOptions(page, "design").click();
      await pickFromSubmenu(page, {
        item: "Move to…",
        picker: "Move #design to…",
        circle: "Platform",
      });
      await expect(undoToast(page, "Moved #design to Platform.")).toBeVisible();
      await expect(circleOption(page, "Design")).toHaveCount(0);
      await expect(circleOption(page, "Platform")).toHaveAccessibleName(holdingChannels(2));
      await expect(createCirclesButton(page, 3)).toBeEnabled();
      await expect(destinationOption(page, "Stays in Slack")).toHaveAccessibleName(holdingTotal(4));

      await destinationOption(page, "Stays in Slack").click();
      await channelOptions(page, "old-launch").click();
      await chooseMenuItem(page, "As its own circle");
      await expect(undoToast(page, "Made Old Launch from 1 channel.")).toBeVisible();
      await expect(circleOption(page, "Old Launch")).toHaveAccessibleName(holdingChannels(1));
      await expect(destinationOption(page, "Stays in Slack")).toHaveAccessibleName(holdingTotal(3));

      await bringBackButton(page, "book-club").click();
      await expect(undoToast(page, "Brought #book-club back into Platform.")).toBeVisible();
      await expect(circleOption(page, "Platform")).toHaveAccessibleName(holdingChannels(3));
      await expect(summaryCount(page, "4 circles")).toBeVisible();
      await expect(summaryCount(page, "1 channel imports full history")).toBeVisible();
      await expect(summaryCount(page, "2 stay in Slack")).toBeVisible();
      await expect(destinationOption(page, "Full history")).toHaveAccessibleName(holdingTotal(1));

      await createCirclesButton(page, 4).click();
      await expect(undoToast(page, "Brought #book-club back into Platform.")).toBeHidden();

      await expect(page.getByRole("heading", { name: "Invite your people" })).toBeVisible({
        timeout: 30_000,
      });

      await page.getByRole("button", { name: "Back" }).first().click();
      await expect(page).toHaveURL(/\/onboarding\/slack\?step=circles/);
      await expectAppStarted(page);
      await expect(circleOption(page, "Platform")).toBeVisible({
        timeout: CIRCLES_CREATION_TIMEOUT,
      });
      await expect(page.getByText(CREATING_CIRCLES_LINE)).toHaveCount(0);
      await expect(page.getByText(CIRCLES_SET_UP_LINE)).toBeVisible();
      await expect(circlesNav(page).getByRole("option")).toHaveText([
        /General/,
        /Platform/,
        /Incident 2026 02/,
        /Incidents/,
        /Old Launch/,
        /Full history/,
        /Stays in Slack/,
      ]);
      await expect(destinationOption(page, "Full history")).toHaveAccessibleName(holdingTotal(1));
      await expect(destinationOption(page, "Stays in Slack")).toHaveAccessibleName(holdingTotal(2));
      await expect(page.getByRole("checkbox")).toHaveCount(0);
      await expect(page.getByRole("button", { name: /^Options for/ })).toHaveCount(0);
      await expect(page.getByRole("button", { name: "Continue" })).toBeVisible();
      await expect(page.getByRole("button", { name: /^Create/ })).toHaveCount(0);
      await page.getByRole("button", { name: "Continue" }).click();
      await expect(page.getByRole("heading", { name: "Invite your people" })).toBeVisible();

      const people = page.getByRole("list", { name: "People from Slack" });
      await expect(people.getByRole("checkbox", { name: "Invite Ada Lovelace" })).toBeChecked();
      await expect(
        people.getByRole("checkbox", { name: "Invite Margaret Hamilton" }),
      ).not.toBeChecked();
      await expect(people.getByText("Deploy Bot")).toHaveCount(0);
      await expect(page.getByRole("button", { name: "Invite 3 people" })).toBeVisible();

      await page.getByRole("checkbox", { name: "Select everyone you can invite" }).click();
      await expect(
        people.getByRole("checkbox", { name: "Invite Margaret Hamilton" }),
      ).toBeChecked();
      await page.getByRole("button", { name: "Invite 4 people" }).click();

      await expect(page.getByRole("heading", { name: "Tell your team you're moving" })).toBeVisible(
        {
          timeout: 30_000,
        },
      );
      await expect(page.getByRole("switch", { name: "Send an announcement" })).toBeChecked();
      await expect(page.locator("#slack-announce-channel")).toContainText("#general");
      const announcement =
        "Hi everyone, we're moving from Slack to Reintersect. From now on we'll talk there, and our channels are already set up as circles. Check your work email for your invite, or sign in with it at the link below.";
      await expect(page.getByRole("figure", { name: "What we'll send" })).toContainText(
        announcement,
      );
      const postsBefore = (await fakeSlackPosts()).length;
      await page.getByRole("button", { name: "Send and continue" }).click();

      await expect(page.getByRole("heading", { name: "Bring the extras" })).toBeVisible({
        timeout: 30_000,
      });
      await expect(page.getByRole("switch", { name: "Custom emoji" })).toBeChecked();
      const historyWindow = page.getByRole("combobox", { name: "History to bring" });
      await expect(historyWindow).toContainText("Last 30 days");
      await historyWindow.click();
      await expect(page.getByRole("option", { name: "Last 90 days" })).toHaveAttribute(
        "data-disabled",
        "",
      );
      await page.getByRole("option", { name: "Last 30 days" }).click();
      await expect(historyWindow).toContainText("Last 30 days");
      const pins = page.getByRole("switch", { name: "Pinned messages" });
      await expect(pins).toBeChecked();
      await pins.click();
      await expect(pins).not.toBeChecked();
      await page.getByRole("button", { name: "Finish setup", exact: true }).click();

      await expect(
        page.getByRole("heading", { name: "Now bring your message history" }),
      ).toBeVisible({ timeout: 30_000 });
      const summary = page.getByRole("region", { name: "What's set up" });
      await expect(summary).toContainText("5 circles from 8 channels");
      await expect(summary).toContainText("4 invites");
      await expect(summary).toContainText("Announcement sent in Slack");
      await expect(
        summary
          .getByRole("listitem")
          .filter({ hasText: "Message history: waiting for your export" }),
      ).toHaveAttribute("data-status", "todo");
      await expect(page.getByRole("button", { name: "Start import" })).toBeDisabled();

      await awaitServerMutations(page);

      await page.getByRole("button", { name: "I'll do this later" }).click();
      await expect(page).toHaveURL(/\/onboarding\/plan/, { timeout: 30_000 });
      await expectOnboardingStep(page, 5, 6);
      await skipOnboardingStep(page, /\/onboarding\/tools/);
      await expectOnboardingStep(page, 6, 6);

      const chatImport = await readChatImportForUser(email);
      expect(chatImport.circlesStatus).toBe("completed");
      const circles = chatImport.groups.filter((group) => group.confirmed);
      const channelNamed = (name: string) =>
        chatImport.channels.find((channel) => channel.name === name);

      expect(circles.map((group) => group.team?.name).sort()).toEqual([
        "General",
        "Incident 2026 02",
        "Incidents",
        "Old Launch",
        "Platform",
      ]);
      expect(
        circles
          .find((group) => group.team?.name === "Platform")
          ?.channels.map((channel) => channel.name)
          .sort(),
      ).toEqual(["book-club", "design", "engineering"]);
      const incidents = circles.find((group) => group.team?.name === "Incidents");

      expect(incidents?.channels.map((channel) => channel.name).sort()).toEqual([
        "incident-2026-01",
        "incidents",
      ]);
      expect(
        circles
          .find((group) => group.team?.name === "Old Launch")
          ?.channels.map((channel) => channel.decision),
      ).toEqual(["keep"]);
      expect(channelNamed("incident-2026-01")).toMatchObject({
        groupId: incidents?.id,
        decision: "fold",
        skipReason: null,
        recentMessageCount: 0,
      });
      expect(channelNamed("deploys")).toMatchObject({
        groupId: null,
        decision: "skip",
        skipReason: "botFeed",
        botNames: ["GitHub Actions", "Vercel"],
      });
      expect(channelNamed("github")).toMatchObject({
        groupId: null,
        decision: "skip",
        skipReason: "botFeed",
      });
      expect(chatImport.people.filter((person) => person.inviteStatus === "invited")).toHaveLength(
        4,
      );
      expect(chatImport.windowDays).toBe(30);
      expect(chatImport.includePins).toBe(false);
      expect(chatImport.includeEmoji).toBe(true);
      expect(chatImport.announcedAt).not.toBeNull();
      expect(chatImport.wizardStep).toBe("export");

      const posts = await fakeSlackPosts();
      const posted = posts
        .slice(postsBefore)
        .find((post) => post.channel === "C_GENERAL" && post.text.startsWith(announcement));
      expect(posted).toBeDefined();

      await expect
        .poll(
          async () => {
            const { customEmojiImported, customEmojiSkipped } = await readChatImportForUser(email);

            return { customEmojiImported, customEmojiSkipped };
          },
          { timeout: EMOJI_IMPORT_TIMEOUT },
        )
        .toEqual({ customEmojiImported: 3, customEmojiSkipped: 1 });
    } finally {
      await context.close();
    }
  });

  test("shows confirmed circles as being created until the worker finishes them", async ({
    browser,
    playwright,
  }) => {
    const fixture = await createChatImportWorkspace({ apiRequest: playwright.request });
    const context = await browser.newContext({
      ...DESKTOP_CONTEXT_OPTIONS,
      storageState: fixture.storageState,
    });

    try {
      const seeded = await seedChatImport({
        orgId: fixture.workspace.id,
        createdByMemberId: fixture.owner.memberId,
        wizardStep: "people",
        channels: [
          { sourceChannelId: "C_GENERAL", name: "general", isGeneral: true },
          { sourceChannelId: "C_ENGINEERING", name: "engineering" },
        ],
        groups: [
          { name: "General", isGeneral: true, channels: ["C_GENERAL"] },
          { name: "Platform", channels: ["C_ENGINEERING"] },
        ],
      });
      await advanceChatImport(seeded.importId, { circlesStatus: "queued" });

      const page = await context.newPage();
      await page.goto(CIRCLES_STEP_URL, { waitUntil: "load" });

      const creating = page.getByRole("status").filter({ hasText: CREATING_CIRCLES_LINE });

      await expectAppStarted(page);
      await expect(creating).toBeVisible({ timeout: 30_000 });
      await expect(page.getByRole("heading", { name: "Choose your circles" })).toBeVisible();
      await expect(page.getByText(CIRCLES_SAVED_LINE)).toBeVisible();
      await expect(circlesNav(page)).toHaveCount(0);
      await expect(page.getByRole("button", { name: /^Create/ })).toHaveCount(0);

      await advanceChatImport(seeded.importId, { circlesStatus: "completed" });
      await expect(circleOption(page, "Platform")).toBeVisible();
      await expect(creating).toHaveCount(0);
      await expect(page.getByText(CIRCLES_SET_UP_LINE)).toBeVisible();
      await expect(circleOption(page, "General")).toBeVisible();
      await circleOption(page, "Platform").click();
      await expect(page.getByRole("heading", { name: "Platform" })).toBeVisible();
      await expect(channelRow(page, "engineering")).toBeVisible();
      await expect(page.getByRole("checkbox")).toHaveCount(0);
      await expect(page.getByRole("button", { name: "Continue" })).toBeVisible();
    } finally {
      await context.close();
      await fixture.cleanup();
    }
  });

  test("reconnects Slack when the import lacks the search permission", async ({
    browser,
    playwright,
  }) => {
    test.setTimeout(180_000);

    const fixture = await createChatImportWorkspace({ apiRequest: playwright.request });
    const context = await browser.newContext({
      ...DESKTOP_CONTEXT_OPTIONS,
      storageState: fixture.storageState,
    });

    try {
      const seeded = await seedChatImport({
        orgId: fixture.workspace.id,
        createdByMemberId: fixture.owner.memberId,
        status: "failed",
        wizardStep: "circles",
        channels: [{ sourceChannelId: "C_GENERAL", name: "general", isGeneral: true }],
      });
      await advanceChatImport(seeded.importId, {
        proposalStatus: "failed",
        failedStage: "circles",
        failureCode: "scopeMissing",
      });

      const page = await context.newPage();
      await page.goto(CIRCLES_STEP_URL, { waitUntil: "load" });

      const notice = page.getByRole("alert").filter({ hasText: RECONNECT_LINE });

      await expectAppStarted(page);
      await expect(notice).toBeVisible({ timeout: RECONNECT_NOTICE_TIMEOUT });
      await expect(notice).toContainText("Reconnect Slack once to continue.");
      await expect(circlesNav(page)).toHaveCount(0);
      await expect(page.getByRole("button", { name: /^Create/ })).toHaveCount(0);

      await page.getByRole("button", { name: "Reconnect Slack" }).click();

      await expect(circlesNav(page)).toBeVisible({ timeout: PROPOSAL_TIMEOUT });
      await expectAppStarted(page);
      await expect(notice).toHaveCount(0);
      await expect(destinationOption(page, "Stays in Slack")).toHaveAccessibleName(holdingTotal(3));
      await expect(createCirclesButton(page, 5)).toBeEnabled();

      const reconnected = await readChatImport(fixture.workspace.id);

      expect(reconnected.id).not.toBe(seeded.importId);
      expect(reconnected).toMatchObject({
        status: "active",
        proposalStatus: "completed",
        failedStage: null,
        failureCode: null,
      });
      expect(reconnected.activitySweptAt).not.toBeNull();
    } finally {
      await context.close();
      await fixture.cleanup();
    }
  });
});

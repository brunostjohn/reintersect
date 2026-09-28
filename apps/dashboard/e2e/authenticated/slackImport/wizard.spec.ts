import { expect } from "@playwright/test";
import { fakeSlackPosts } from "$e2e/fakeSlack/server";
import {
  completeProfileSetup,
  expectOnboardingStep,
  loginAsBareUser,
  skipOnboardingStep,
} from "$e2e/fixtures/onboarding";
import { awaitServerMutations } from "$e2e/fixtures/serverMutations";
import { shortId } from "$e2e/fixtures/shortId";
import { readSlackImportForUser } from "$e2e/fixtures/slackImport";
import { test } from "$e2e/fixtures/users";

const PROPOSAL_TIMEOUT = 90_000;

const EMOJI_IMPORT_TIMEOUT = 60_000;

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
      await skipOnboardingStep(page, "/onboarding/slack");

      await page.getByRole("button", { name: "Start from Slack" }).click();

      await expect(page.getByRole("heading", { name: "Choose your circles" })).toBeVisible({
        timeout: PROPOSAL_TIMEOUT,
      });
      await expect(page).toHaveURL(/\/onboarding\/slack\?step=circles/);
      await expect(page.getByRole("article", { name: "Your General circle" })).toBeVisible();

      const folded = page.getByRole("region", { name: "Becomes one conversation" });
      await expect(folded).toBeVisible();
      await expect(page.getByRole("article", { name: "Incident" })).toHaveCount(0);
      await expect(
        folded.getByText(/incident-2026-01 becomes one conversation in .*Engineering/),
      ).toBeAttached();
      await expect(
        folded.getByText(/incident-2026-02 becomes one conversation in .*Engineering/),
      ).toBeAttached();

      await page
        .getByRole("article", { name: "Engineering" })
        .getByLabel("Circle name")
        .fill("Platform");
      const platform = page.getByRole("article", { name: "Platform" });
      await expect(platform).toBeVisible();
      await expect(
        folded.getByText(/incident-2026-02 becomes one conversation in .*Platform/),
      ).toBeAttached();

      await folded.getByRole("button", { name: "Options for #incident-2026-01" }).click();
      await page.getByRole("menuitem", { name: "Make it a circle instead" }).click();
      await expect(page.getByRole("article", { name: "Incident 2026 01" })).toBeVisible();
      await expect(folded.getByText(/incident-2026-01 becomes one conversation/)).toHaveCount(0);

      await page.getByRole("button", { name: "Options for #design" }).click();
      await page.getByRole("menuitem", { name: "Move to…" }).click();
      await page.getByRole("menuitem", { name: /Platform/ }).click();
      await expect(platform.getByRole("button", { name: "Options for #design" })).toBeVisible();
      await expect(page.getByRole("article", { name: "Design" })).toHaveCount(0);

      await page.getByRole("button", { name: /^Skipped/ }).click();
      await page.getByRole("button", { name: "Include #old-launch as its own circle" }).click();
      await expect(page.getByRole("article", { name: "Old Launch" })).toBeVisible();

      await page.getByRole("button", { name: "Create 4 circles" }).click();

      await expect(page.getByRole("heading", { name: "Invite your people" })).toBeVisible({
        timeout: 30_000,
      });

      await page.getByRole("button", { name: "Back" }).first().click();
      await expect(page).toHaveURL(/\/onboarding\/slack\?step=circles/);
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
      const historyWindow = page.getByRole("button", { name: "History to bring" });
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
      await expect(summary).toContainText("4 circles from 6 channels");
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

      const slackImport = await readSlackImportForUser(email);
      const circles = slackImport.groups.filter((group) => group.confirmed);
      expect(circles.map((group) => group.team?.name).sort()).toEqual(
        ["General", "Incident 2026 01", "Old Launch", "Platform"].sort(),
      );
      const platformChannels = circles.find((group) => group.team?.name === "Platform")?.channels;
      expect(platformChannels?.map((channel) => channel.name).sort()).toEqual([
        "design",
        "engineering",
        "incident-2026-02",
      ]);
      expect(
        platformChannels?.find((channel) => channel.name === "incident-2026-02")?.decision,
      ).toBe("fold");
      expect(
        circles
          .find((group) => group.team?.name === "Incident 2026 01")
          ?.channels.map((channel) => channel.decision),
      ).toEqual(["keep"]);
      expect(slackImport.people.filter((person) => person.inviteStatus === "invited")).toHaveLength(
        4,
      );
      expect(slackImport.windowDays).toBe(30);
      expect(slackImport.includePins).toBe(false);
      expect(slackImport.includeEmoji).toBe(true);
      expect(slackImport.announcedAt).not.toBeNull();
      expect(slackImport.wizardStep).toBe("export");

      const posts = await fakeSlackPosts();
      const posted = posts
        .slice(postsBefore)
        .find((post) => post.channel === "C_GENERAL" && post.text.startsWith(announcement));
      expect(posted).toBeDefined();

      await expect
        .poll(
          async () => {
            const { customEmojiImported, customEmojiSkipped } = await readSlackImportForUser(email);

            return { customEmojiImported, customEmojiSkipped };
          },
          { timeout: EMOJI_IMPORT_TIMEOUT },
        )
        .toEqual({ customEmojiImported: 3, customEmojiSkipped: 1 });
    } finally {
      await context.close();
    }
  });
});

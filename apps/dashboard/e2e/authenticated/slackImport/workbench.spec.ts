import { expect } from "@playwright/test";
import { PHONE_VIEWPORT } from "$e2e/fixtures/browserContext";
import { awaitServerMutations } from "$e2e/fixtures/serverMutations";
import { readSlackImport } from "$e2e/fixtures/slackImport";
import { test } from "./circlesReview";
import {
  bringBackButton,
  bulkBar,
  channelCheckbox,
  channelList,
  channelMenu,
  channelOptions,
  channelRow,
  channelSearch,
  chooseMenuItem,
  circleOption,
  circlesNav,
  createCirclesButton,
  destinationOption,
  dragChannel,
  holdingChannels,
  holdingTotal,
  makeCircle,
  openPickerSubmenu,
  pickCircle,
  pickFromSubmenu,
  pickInSubmenu,
  scrollToEndWithPage,
  summaryCount,
  undoToast,
  workbenchNotice,
} from "./circlesWorkbench";

const PROPOSAL_SYNC_TIMEOUT = 15_000;

const CIRCLES_CREATION_TIMEOUT = 60_000;

const PEOPLE_STEP_TIMEOUT = 30_000;

const INACTIVE_SUGGESTION = "Found 1 inactive channel while you were reviewing.";

const PEOPLE_SUGGESTION = "People write in 1 channel that was left out as an app feed.";

const FIRST_SELECTION = "1 channel selected. Press Escape to reach the actions.";

const EMPTY_CIRCLE_HINT = "Drag channels onto Launch on the left, or use Move to… on any channel.";

const EMPTY_CIRCLE_NOTE = "Circles without channels aren't created.";

test.describe("Slack import circles workbench", () => {
  test("opens on the proposal with every destination in the left pane", async ({
    circlesReview: { page },
  }) => {
    await expect(circlesNav(page).getByRole("option")).toHaveText(
      [/General/, /Platform/, /Design/, /Support/, /New circle/, /Stays in Slack/],
      { timeout: PROPOSAL_SYNC_TIMEOUT },
    );
    await expect(circleOption(page, "General")).toHaveAttribute("aria-selected", "true");
    await expect(page.getByText(/49 channels\s+become/)).toBeVisible();
    await expect(summaryCount(page, "3 circles")).toBeVisible();
    await expect(summaryCount(page, "4 stay in Slack")).toBeVisible();
    await expect(createCirclesButton(page, 3)).toBeEnabled();
    await expect(page.getByRole("button", { name: "More options" })).toHaveCount(0);
    await expect(workbenchNotice(page, PEOPLE_SUGGESTION)).toBeVisible();
    await expect(workbenchNotice(page, INACTIVE_SUGGESTION)).toBeVisible();
  });

  test("leaves a suggested inactive channel in Slack only when asked", async ({
    circlesReview: { page },
  }) => {
    const suggestion = workbenchNotice(page, INACTIVE_SUGGESTION);

    await expect(suggestion).toBeVisible();
    await expect(circleOption(page, "Support")).toHaveAccessibleName(holdingChannels(2));
    await expect(destinationOption(page, "Stays in Slack")).toHaveAccessibleName(holdingTotal(4));

    await suggestion.getByRole("button", { name: "Leave them in Slack" }).click();

    await expect(suggestion).toHaveCount(0);
    await expect(undoToast(page, "1 channel stays in Slack.")).toBeVisible();
    await expect(circleOption(page, "Support")).toHaveAccessibleName(holdingChannels(1));
    await expect(destinationOption(page, "Stays in Slack")).toHaveAccessibleName(holdingTotal(5));

    await destinationOption(page, "Stays in Slack").click();
    await expect(channelRow(page, "help-desk")).toContainText("No messages since");
  });

  test("brings back a channel left out as an app feed where people write", async ({
    circlesReview: { page },
  }) => {
    const suggestion = workbenchNotice(page, PEOPLE_SUGGESTION);

    await expect(suggestion).toBeVisible();
    await destinationOption(page, "Stays in Slack").click();
    await expect(channelRow(page, "ops-alerts")).toContainText("People write here too");

    await suggestion.getByRole("button", { name: "Bring it back", exact: true }).click();

    await expect(suggestion).toHaveCount(0);
    await expect(undoToast(page, "Brought #ops-alerts back into Platform.")).toBeVisible();
    await expect(channelRow(page, "ops-alerts")).toHaveCount(0);
    await expect(circleOption(page, "Platform")).toHaveAccessibleName(holdingChannels(41));
    await expect(destinationOption(page, "Stays in Slack")).toHaveAccessibleName(holdingTotal(3));
    await expect(workbenchNotice(page, INACTIVE_SUGGESTION)).toBeVisible();
  });

  test("finds an off-screen channel by name and moves it from the search results", async ({
    circlesReview: { page },
  }) => {
    await circleOption(page, "Platform").click();

    const platformRows = channelList(page, "Platform");

    await expect(platformRows.getByText("#platform-01", { exact: true })).toBeVisible();
    await expect(platformRows.getByText("#platform-37", { exact: true })).toHaveCount(0);

    await channelSearch(page).fill("platform-37");
    await expect(
      page.getByRole("heading", { name: "1 channel matches “platform-37”" }),
    ).toBeVisible();

    const found = channelRow(page, "platform-37");

    await expect(found.getByText("In Platform", { exact: true })).toBeVisible();
    await channelOptions(page, "platform-37").click();
    await pickFromSubmenu(page, {
      item: "Move to…",
      picker: "Move #platform-37 to…",
      circle: "Design",
    });

    await expect(undoToast(page, "Moved #platform-37 to Design.")).toBeVisible();
    await expect(found.getByText("In Design", { exact: true })).toBeVisible();

    await page.getByRole("button", { name: "Clear search" }).click();
    await expect(channelSearch(page)).toHaveValue("");
    await circleOption(page, "Design").click();
    await expect(channelList(page, "Design").getByRole("listitem")).toHaveText([
      /#brand/,
      /#design/,
      /#platform-37/,
    ]);
    await expect(circleOption(page, "Design")).toHaveAccessibleName(holdingChannels(3));
    await expect(circleOption(page, "Platform")).toHaveAccessibleName(holdingChannels(39));
  });

  test("moves several selected channels at once and undoes it from the toast", async ({
    circlesReview: { page },
  }) => {
    const selected = bulkBar(page);

    await circleOption(page, "Platform").click();
    await channelCheckbox(page, "platform-01").click();
    await expect(workbenchNotice(page, FIRST_SELECTION)).toHaveCount(1);
    await channelCheckbox(page, "platform-02").click();
    await channelCheckbox(page, "platform-03").click();
    await expect(selected).toContainText("3 selected");

    await channelCheckbox(page, "platform-03").press("Escape");

    const moveTo = selected.getByRole("button", { name: "Move to…" });

    await expect(moveTo).toBeFocused();
    await moveTo.click();
    await pickCircle(page, { dialog: "Move 3 channels to…", circle: "Design" });

    const moved = undoToast(page, "Moved 3 channels to Design.");

    await expect(moved).toBeVisible();
    await expect(selected).toBeHidden();
    await expect(circleOption(page, "Design")).toHaveAccessibleName(holdingChannels(5));
    await expect(circleOption(page, "Platform")).toHaveAccessibleName(holdingChannels(37));
    await expect(channelRow(page, "platform-01")).toHaveCount(0);

    await moved.getByRole("button", { name: "Undo" }).click();

    await expect(moved).toBeHidden();
    await expect(circleOption(page, "Platform")).toHaveAccessibleName(holdingChannels(40));
    await expect(circleOption(page, "Design")).toHaveAccessibleName(holdingChannels(2));
    await expect(channelCheckbox(page, "platform-01")).not.toBeChecked();
  });

  test("merges a circle, makes one by hand and creates what the draft describes", async ({
    circlesReview: { page, workspaceId },
  }) => {
    await expect(createCirclesButton(page, 3)).toBeEnabled();

    await circleOption(page, "Support").click();
    await page.getByRole("button", { name: "Merge into…" }).click();
    await pickCircle(page, { dialog: "Merge Support into…", circle: "Design" });

    const merged = undoToast(page, "Merged Support into Design.");

    await expect(merged).toBeVisible();
    await expect(circleOption(page, "Support")).toHaveCount(0);
    await expect(circleOption(page, "Design")).toHaveAttribute("aria-selected", "true");
    await expect(circleOption(page, "Design")).toHaveAccessibleName(holdingChannels(4));
    await expect(channelList(page, "Design").getByRole("listitem")).toHaveText([
      /#brand/,
      /#design/,
      /#help-desk/,
      /#support/,
    ]);
    await expect(summaryCount(page, "2 circles")).toBeVisible();
    await expect(createCirclesButton(page, 3)).toHaveCount(0);
    await expect(createCirclesButton(page, 2)).toBeEnabled();

    await makeCircle(page, { name: "Launch", emoji: "🎉", visibility: "private" });
    await expect(circleOption(page, "Launch")).toHaveAccessibleName(/No channels yet\s*Private$/);
    await expect(circleOption(page, "Launch")).toContainText("🎉");
    await circleOption(page, "Platform").click();
    await channelOptions(page, "platform-01").click();
    await pickFromSubmenu(page, {
      item: "Move to…",
      picker: "Move #platform-01 to…",
      circle: "Launch",
    });
    await expect(undoToast(page, "Moved #platform-01 to Launch.")).toBeVisible();
    await expect(circleOption(page, "Launch")).toHaveAccessibleName(holdingChannels(1));

    await makeCircle(page, { name: "Later" });
    await expect(circleOption(page, "Later")).toHaveAccessibleName(/No channels yet$/);
    await expect(summaryCount(page, "3 circles")).toBeVisible();

    await createCirclesButton(page, 3).click();
    await expect(page.getByRole("heading", { name: "Invite your people" })).toBeVisible({
      timeout: PEOPLE_STEP_TIMEOUT,
    });
    await awaitServerMutations(page);

    const confirmed = await readSlackImport(workspaceId);
    const circles = confirmed.groups.filter((group) => group.confirmed);
    const skipReasonOf = (name: string) =>
      confirmed.channels.find((channel) => channel.name === name)?.skipReason;

    expect(confirmed.groups.map((group) => group.name).sort()).toEqual([
      "Design",
      "General",
      "Launch",
      "Platform",
    ]);
    expect(circles).toHaveLength(4);
    expect(
      circles
        .find((group) => group.name === "Design")
        ?.channels.map((channel) => channel.name)
        .sort(),
    ).toEqual(["brand", "design", "help-desk", "support"]);
    expect(
      circles.find((group) => group.name === "Launch")?.channels.map((channel) => channel.name),
    ).toEqual(["platform-01"]);
    expect(circles.find((group) => group.name === "Launch")).toMatchObject({
      emoji: "🎉",
      createVisibility: "private",
    });
    expect(circles.find((group) => group.name === "Platform")?.channels).toHaveLength(39);
    expect(circles.find((group) => group.name === "Platform")?.createVisibility).toBe("public");
    expect(skipReasonOf("old-launch")).toBe("archived");
    expect(skipReasonOf("deploys")).toBe("botFeed");
    expect(skipReasonOf("ops-alerts")).toBe("user");
    expect(skipReasonOf("book-club")).toBe("inactive");

    await expect
      .poll(async () => (await readSlackImport(workspaceId)).circlesStatus, {
        timeout: CIRCLES_CREATION_TIMEOUT,
      })
      .toBe("completed");

    const created = await readSlackImport(workspaceId);
    const teamOf = (name: string) => created.groups.find((group) => group.name === name)?.team;

    expect(created.groups.map((group) => group.team?.name).sort()).toEqual([
      "Design",
      "General",
      "Launch",
      "Platform",
    ]);
    expect(teamOf("Launch")).toMatchObject({ emoji: "🎉", visibility: "private" });
    expect(teamOf("Platform")).toMatchObject({ visibility: "public" });
  });

  test("brings channels that stay in Slack back into circles", async ({
    circlesReview: { page },
  }) => {
    await summaryCount(page, "4 stay in Slack").click();
    await expect(page.getByRole("heading", { name: /^Stays in Slack/ })).toBeFocused();
    await expect(channelList(page, "Stays in Slack").getByRole("listitem")).toHaveText([
      /Archived in Slack\s*1/,
      /#old-launch/,
      /App feeds\s*2/,
      /#deploys[\s\S]*Messages from GitHub Actions and Vercel/,
      /#ops-alerts[\s\S]*People write here too/,
      /No messages in 90 days\s*1/,
      /#book-club[\s\S]*Last message/,
    ]);
    await expect(channelRow(page, "old-launch")).not.toContainText("Archived in Slack");

    await bringBackButton(page, "book-club").click();
    await expect(undoToast(page, "Brought #book-club back into Design.")).toBeVisible();
    await expect(channelRow(page, "book-club")).toHaveCount(0);
    await expect(destinationOption(page, "Stays in Slack")).toHaveAccessibleName(holdingTotal(3));
    await expect(circleOption(page, "Design")).toHaveAccessibleName(holdingChannels(3));

    await channelOptions(page, "deploys").click();
    await expect(page.getByRole("menuitem")).toHaveText(["Into…", "As its own circle"]);
    await pickFromSubmenu(page, {
      item: "Into…",
      picker: "Bring #deploys back into…",
      circle: "Platform",
    });

    await expect(undoToast(page, "Brought #deploys back into Platform.")).toBeVisible();
    await expect(channelRow(page, "deploys")).toHaveCount(0);
    await expect(circleOption(page, "Platform")).toHaveAccessibleName(holdingChannels(41));
    await expect(summaryCount(page, "2 stay in Slack")).toBeVisible();
    await expect(createCirclesButton(page, 3)).toBeEnabled();
  });

  test("resets the draft to the proposal, dismissals included, and undoes the reset", async ({
    circlesReview: { page },
  }) => {
    const suggestion = workbenchNotice(page, INACTIVE_SUGGESTION);

    await suggestion.getByRole("button", { name: "Dismiss" }).click();
    await expect(suggestion).toHaveCount(0);
    await expect(workbenchNotice(page, PEOPLE_SUGGESTION)).toBeVisible();

    await circleOption(page, "Design").click();
    await channelOptions(page, "brand").click();
    await chooseMenuItem(page, "Leave in Slack");
    await expect(undoToast(page, "#brand stays in Slack.")).toBeVisible();

    await circleOption(page, "Support").click();
    await page.getByRole("button", { name: "Don't create" }).click();
    await expect(undoToast(page, "Support won't be created.")).toBeVisible();
    await expect(circleOption(page, "Support")).toHaveAccessibleName(/Not created/);
    await expect(createCirclesButton(page, 2)).toBeEnabled();
    await expect(destinationOption(page, "Stays in Slack")).toHaveAccessibleName(holdingTotal(7));

    await page.getByRole("button", { name: "More options" }).click();
    await chooseMenuItem(page, "Reset to proposal");

    const confirmation = page.getByRole("alertdialog", { name: "Reset to the proposal?" });

    await confirmation.getByRole("button", { name: "Reset", exact: true }).click();
    await expect(confirmation).toBeHidden();

    const reset = undoToast(page, "Back to the proposal.");

    await expect(reset).toBeVisible();
    await expect(createCirclesButton(page, 3)).toBeEnabled();
    await expect(circleOption(page, "Support")).toHaveAccessibleName(holdingChannels(2));
    await expect(circleOption(page, "Design")).toHaveAccessibleName(holdingChannels(2));
    await expect(destinationOption(page, "Stays in Slack")).toHaveAccessibleName(holdingTotal(4));
    await expect(suggestion).toBeVisible();

    await reset.getByRole("button", { name: "Undo" }).click();

    await expect(reset).toBeHidden();
    await expect(createCirclesButton(page, 2)).toBeEnabled();
    await expect(circleOption(page, "Support")).toHaveAccessibleName(/Not created/);
    await expect(circleOption(page, "Design")).toHaveAccessibleName(holdingChannels(1));
    await expect(destinationOption(page, "Stays in Slack")).toHaveAccessibleName(holdingTotal(7));
    await expect(suggestion).toHaveCount(0);
  });

  test("opens a channel's menu on right-click or Shift+F10, moves it from the submenu and leaves another in Slack", async ({
    circlesReview: { page },
  }) => {
    await circleOption(page, "Platform").click();
    await channelRow(page, "platform-01").click({ button: "right" });
    await expect(channelMenu(page, "platform-01").getByRole("menuitem")).toHaveText([
      "Move to…",
      "Turn into one conversation",
      "Leave in Slack",
    ]);
    await expect(channelRow(page, "platform-01").locator("[data-menu-open]")).toHaveCount(1);

    const submenu = await openPickerSubmenu(page, {
      item: "Move to…",
      picker: "Move #platform-01 to…",
    });

    await expect(submenu.getByRole("combobox")).toBeFocused();
    await expect(page.getByRole("menu")).toHaveCount(2);
    await expect(channelRow(page, "platform-01").locator("[data-menu-open]")).toHaveCount(1);
    await expect(submenu.getByRole("group", { name: "Suggested" }).getByRole("option")).toHaveText([
      /Support/,
    ]);
    await expect(submenu.getByRole("group", { name: "Circles" }).getByRole("option")).toHaveText([
      /General/,
      /Design/,
    ]);
    await pickInSubmenu(submenu, "Design");

    await expect(undoToast(page, "Moved #platform-01 to Design.")).toBeVisible();
    await expect(channelRow(page, "platform-01")).toHaveCount(0);
    await expect(circleOption(page, "Design")).toHaveAccessibleName(holdingChannels(3));
    await expect(circleOption(page, "Platform")).toHaveAccessibleName(holdingChannels(39));

    await channelRow(page, "platform-02").click({ button: "right" });
    await expect(channelMenu(page, "platform-02")).toBeVisible();
    await chooseMenuItem(page, "Leave in Slack");

    await expect(undoToast(page, "#platform-02 stays in Slack.")).toBeVisible();
    await expect(channelRow(page, "platform-02")).toHaveCount(0);
    await expect(circleOption(page, "Platform")).toHaveAccessibleName(holdingChannels(38));
    await expect(destinationOption(page, "Stays in Slack")).toHaveAccessibleName(holdingTotal(5));

    await channelCheckbox(page, "platform-03").press("Shift+F10");
    await expect(channelMenu(page, "platform-03")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("menu")).toBeHidden();
    await expect(channelRow(page, "platform-03").locator("[data-menu-open]")).toHaveCount(0);

    await destinationOption(page, "Stays in Slack").click();
    await expect(channelRow(page, "platform-02")).toBeVisible();
  });

  test("drags a channel into a circle made by hand, then undoes it and removes the circle", async ({
    circlesReview: { page },
  }) => {
    const launch = circleOption(page, "Launch");
    const launchName = page.getByRole("textbox", { name: "Circle name" });

    await makeCircle(page, { name: "Launch" });

    await expect(undoToast(page, "Made Launch.")).toHaveCount(0);
    await expect(launch).toHaveAttribute("aria-selected", "true");
    await expect(launch).toHaveAccessibleName(/^Launch\s*No channels yet$/);
    await expect(launchName).toHaveValue("Launch");
    await expect(page.getByRole("heading", { level: 2 }).filter({ has: launchName })).toBeFocused();
    await expect(page.getByText(EMPTY_CIRCLE_HINT)).toBeVisible();
    await expect(page.getByText(EMPTY_CIRCLE_NOTE)).toBeVisible();
    await expect(createCirclesButton(page, 3)).toBeEnabled();
    await expect(circlesNav(page).getByRole("option")).toHaveText([
      /General/,
      /Platform/,
      /Design/,
      /Support/,
      /Launch/,
      /New circle/,
      /Stays in Slack/,
    ]);

    await circleOption(page, "Platform").click();
    await dragChannel(page, { channel: "platform-01", onto: launch, accepted: true });

    const moved = undoToast(page, "Moved #platform-01 to Launch.");

    await expect(moved).toBeVisible();
    await expect(launch).toHaveAccessibleName(holdingChannels(1));
    await expect(circleOption(page, "Platform")).toHaveAccessibleName(holdingChannels(39));
    await expect(createCirclesButton(page, 4)).toBeEnabled();

    await launch.click();
    await expect(channelList(page, "Launch").getByRole("listitem")).toHaveText([/#platform-01/]);

    await moved.getByRole("button", { name: "Undo" }).click();

    await expect(moved).toBeHidden();
    await expect(launch).toHaveAccessibleName(/No channels yet$/);
    await expect(page.getByText(EMPTY_CIRCLE_HINT)).toBeVisible();
    await expect(circleOption(page, "Platform")).toHaveAccessibleName(holdingChannels(40));
    await expect(createCirclesButton(page, 3)).toBeEnabled();

    await page.getByRole("button", { name: "Remove circle", exact: true }).click();

    await expect(undoToast(page, "Removed Launch.")).toBeVisible();
    await expect(launch).toHaveCount(0);
    await expect(circlesNav(page).getByRole("option")).toHaveText([
      /General/,
      /Platform/,
      /Design/,
      /Support/,
      /New circle/,
      /Stays in Slack/,
    ]);
  });

  test("drops dragged channels on Stays in Slack and on a circle, never on their own circle", async ({
    circlesReview: { page },
  }) => {
    const platform = circleOption(page, "Platform");
    const staysInSlack = destinationOption(page, "Stays in Slack");

    await platform.click();
    await dragChannel(page, { channel: "platform-01", onto: platform, accepted: false });

    await expect(channelRow(page, "platform-01")).toBeVisible();
    await expect(platform).toHaveAccessibleName(holdingChannels(40));
    await expect(undoToast(page, "#platform-01")).toHaveCount(0);

    await dragChannel(page, { channel: "platform-01", onto: staysInSlack, accepted: true });

    await expect(undoToast(page, "#platform-01 stays in Slack.")).toBeVisible();
    await expect(channelRow(page, "platform-01")).toHaveCount(0);
    await expect(platform).toHaveAccessibleName(holdingChannels(39));
    await expect(staysInSlack).toHaveAccessibleName(holdingTotal(5));

    await channelCheckbox(page, "platform-02").click();
    await channelCheckbox(page, "platform-03").click();
    await expect(bulkBar(page)).toContainText("2 selected");
    await dragChannel(page, {
      channel: "platform-03",
      onto: circleOption(page, "Design"),
      accepted: true,
    });

    await expect(undoToast(page, "Moved 2 channels to Design.")).toBeVisible();
    await expect(bulkBar(page)).toBeHidden();
    await expect(circleOption(page, "Design")).toHaveAccessibleName(holdingChannels(4));
    await expect(platform).toHaveAccessibleName(holdingChannels(37));

    await staysInSlack.click();
    await expect(channelRow(page, "platform-01")).toBeVisible();
  });

  test("renames a circle from its right-click menu without reordering the left pane", async ({
    circlesReview: { page },
  }) => {
    const menu = page.getByRole("menu", { name: "Options for Design", exact: true });
    const circleName = page.getByRole("textbox", { name: "Circle name" });

    await circleOption(page, "Design").click({ button: "right" });
    await expect(menu.getByRole("menuitem")).toHaveText(["Rename", "Merge into…", "Don't create"]);
    await expect(circleOption(page, "Design")).toHaveAttribute("data-menu-open");
    await chooseMenuItem(page, "Rename");

    await expect(circleOption(page, "Design")).toHaveAttribute("aria-selected", "true");
    await expect(circleName).toBeFocused();
    await expect(circleName).toHaveValue("Design");

    await page.keyboard.type("Writing");

    await expect(circleName).toHaveValue("Writing");
    await expect(circleOption(page, "Writing")).toHaveAttribute("aria-selected", "true");
    await expect(circlesNav(page).getByRole("option")).toHaveText([
      /General/,
      /Platform/,
      /Writing/,
      /Support/,
      /New circle/,
      /Stays in Slack/,
    ]);
  });
});

test.describe("Slack import circles workbench on a phone", () => {
  test.use({ reviewViewport: PHONE_VIEWPORT });

  test("opens a row's actions in a drawer and scrolls the channels with the page", async ({
    circlesReview: { page },
  }) => {
    const actions = page.getByRole("dialog", { name: "Options for #platform-01", exact: true });
    const channels = channelList(page, "Platform");

    await expect(circlesNav(page).getByRole("option")).toHaveText(
      [/General/, /Stays in Slack/, /Platform/, /Design/, /Support/, /New circle/],
      { timeout: PROPOSAL_SYNC_TIMEOUT },
    );

    await circleOption(page, "Platform").click();
    await channelOptions(page, "platform-01").click();
    await expect(actions.getByRole("button")).toHaveText([
      "Move to…",
      "Turn into one conversation",
      "Leave in Slack",
    ]);
    await expect(page.getByRole("menu")).toHaveCount(0);
    await actions.getByRole("button", { name: "Leave in Slack", exact: true }).click();

    await expect(actions).toBeHidden();
    await expect(undoToast(page, "#platform-01 stays in Slack.")).toBeVisible();
    await expect(channelRow(page, "platform-01")).toHaveCount(0);
    await expect(channelRow(page, "platform-02")).toBeVisible();
    await expect(channelRow(page, "platform-40")).toHaveCount(0);

    await expect
      .poll(() => scrollToEndWithPage(channels))
      .toEqual({ scrollerHoldsPageTitle: true, scrolled: true });
    await expect(channelRow(page, "platform-40")).toBeVisible();
  });
});

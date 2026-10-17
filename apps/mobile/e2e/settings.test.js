const { by, element, expect, waitFor } = require("detox");
const { openSettings } = require("./flows");
const { ensureLoggedIn, goBack, tapNative, waitForHome } = require("./helpers");

const INVITE_PEOPLE_LABEL = "Invite people";

describe("settings", () => {
  beforeAll(async () => {
    await ensureLoggedIn();
  });

  it("opens the settings hub and renders its rows", async () => {
    await openSettings();

    await waitFor(element(by.id("settingsProfileRow")))
      .toBeVisible()
      .withTimeout(10_000);
    await expect(element(by.id("settingsWorkspaceProfileRow"))).not.toExist();
    await waitFor(element(by.id("settingsWorkspaceRow")))
      .toExist()
      .withTimeout(15_000);
    await expect(element(by.id("settingsMembersRow"))).toExist();
    await expect(element(by.id("settingsInvitesRow"))).not.toExist();

    await waitFor(element(by.id("settingsSignOutButton")))
      .toBeVisible()
      .whileElement(by.id("settingsScreen"))
      .scroll(300, "down");
  });

  it("opens the profile subscreen and navigates back", async () => {
    await element(by.id("settingsScreen")).scrollTo("top");
    await element(by.id("settingsProfileRow")).tap();

    await waitFor(element(by.id("settingsProfileScreen")))
      .toExist()
      .withTimeout(15_000);
    await waitFor(element(by.id("settingsFirstNameInput")))
      .toBeVisible()
      .withTimeout(10_000);

    await goBack(by.id("settingsProfileScreen"));
    await waitFor(element(by.id("settingsProfileRow")))
      .toBeVisible()
      .withTimeout(10_000);

    await goBack(by.id("settingsScreen"));
    await waitForHome(10_000);
  });

  it("shows the workspace switcher trigger", async () => {
    await waitFor(element(by.id("workspaceSwitcherButton")))
      .toExist()
      .withTimeout(10_000);
  });

  it("opens the seeded owner's workspace and member-access settings", async () => {
    await openSettings();
    await waitFor(element(by.id("settingsWorkspaceRow")))
      .toBeVisible()
      .whileElement(by.id("settingsScreen"))
      .scroll(200, "down");
    await element(by.id("settingsWorkspaceRow")).tap();
    await waitFor(element(by.id("settingsWorkspaceScreen")))
      .toExist()
      .withTimeout(15_000);
    await waitFor(element(by.id("settingsWorkspaceNameInput")))
      .toBeVisible()
      .withTimeout(10_000);

    await goBack(by.id("settingsWorkspaceScreen"));
    await waitFor(element(by.id("settingsMembersRow")))
      .toBeVisible()
      .whileElement(by.id("settingsScreen"))
      .scroll(200, "down");
    await element(by.id("settingsMembersRow")).tap();
    await waitFor(element(by.id("settingsMembersScreen")))
      .toExist()
      .withTimeout(15_000);
    await waitFor(element(by.type("UISearchBarTextField")))
      .toExist()
      .withTimeout(10_000);
    await waitFor(element(by.id("settingsMembersFilter")))
      .toExist()
      .withTimeout(10_000);

    await tapNative(by.label(INVITE_PEOPLE_LABEL));
    await waitFor(element(by.id("settingsInviteEmailInput")))
      .toBeVisible()
      .withTimeout(10_000);
    await expect(element(by.id("settingsSendInviteButton"))).toBeVisible();
    await element(by.id("inviteSheetCancel")).tap();
    await waitFor(element(by.id("settingsInviteEmailInput")))
      .not.toExist()
      .withTimeout(10_000);

    await goBack(by.id("settingsMembersScreen"));
    await waitFor(element(by.id("settingsMembersRow")))
      .toBeVisible()
      .withTimeout(10_000);
    await goBack(by.id("settingsScreen"));
    await waitForHome(10_000);
  }, 300_000);
});

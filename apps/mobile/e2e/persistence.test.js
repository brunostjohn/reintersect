const { by, device, element, expect, waitFor } = require("detox");
const { closeComposerDiscarding } = require("./flows");
const {
  COMPOSER_URL,
  ensureLoggedIn,
  typeInComposer,
  uniqueSuffix,
  waitForHome,
} = require("./helpers");

const FRENS_COMPOSER_URL = `${COMPOSER_URL}?circleSlug=frens`;
const DRAFT_FLUSH_MS = 1500;

const openComposer = async () => {
  await device.openURL({ url: FRENS_COMPOSER_URL });
  await waitFor(element(by.id("composerTitleInput")))
    .toBeVisible()
    .withTimeout(15_000);
};

describe("persistence", () => {
  beforeAll(async () => {
    await ensureLoggedIn();
  });

  it("restores a local composer draft after a cold relaunch without reinstalling", async () => {
    const suffix = uniqueSuffix();
    const title = `Cold draft ${suffix}`;
    const body = `Preserved body ${suffix}`;

    await openComposer();
    await closeComposerDiscarding();
    await openComposer();
    await element(by.id("composerTitleInput")).typeText(title);
    await typeInComposer("Write something...", body);
    await new Promise((resolve) => setTimeout(resolve, DRAFT_FLUSH_MS));

    await device.terminateApp();
    await device.launchApp({ newInstance: true });
    await waitForHome();
    await waitFor(element(by.id("circleRow-frens")))
      .toExist()
      .withTimeout(20_000);

    await openComposer();
    await expect(element(by.id("composerTitleInput"))).toHaveText(title);
    await expect(element(by.type("EnrichedInputTextView").and(by.text(body))).atIndex(0)).toExist();

    await closeComposerDiscarding();
  });
});

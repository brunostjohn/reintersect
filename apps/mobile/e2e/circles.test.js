const { by, element, waitFor } = require("detox");
const {
  confirmCircleDangerAction,
  createCircle,
  deleteOwnReply,
  openCircleSettings,
  openSeededConversation,
  postReply,
} = require("./flows");
const {
  HYDRATION_TIMEOUT,
  ensureHome,
  ensureLoggedIn,
  goBack,
  revealOnHome,
  uniqueSuffix,
} = require("./helpers");

describe("circles", () => {
  beforeAll(async () => {
    await ensureLoggedIn();
  });

  it("opens the Frens circle, opens a conversation, and replies", async () => {
    await openSeededConversation();

    const replyCard = await postReply(`detox reply ${uniqueSuffix()}`);

    await deleteOwnReply(replyCard);
  }, 300_000);

  it("creates a circle, sees it on Home, and deletes it from settings", async () => {
    await ensureHome();

    const suffix = uniqueSuffix();
    const name = `Detox Circle ${suffix}`;
    const slug = `detox-circle-${suffix}`;

    await createCircle({ name });

    await goBack(by.id("circleHero"));
    await revealOnHome(by.id(`circleRow-${slug}`));

    await element(by.id(`circleRow-${slug}`)).tap();
    await openCircleSettings();

    await element(by.id("circleSettingsGeneralRow")).tap();
    await waitFor(element(by.id("circleSettingsGeneralScreen")))
      .toExist()
      .withTimeout(10_000);
    await goBack(by.id("circleSettingsGeneralScreen"));
    await waitFor(element(by.id("circleSettingsAccessRow")))
      .toBeVisible()
      .withTimeout(10_000);

    await element(by.id("circleSettingsAccessRow")).tap();
    await waitFor(element(by.id("circleSettingsAccessScreen")))
      .toExist()
      .withTimeout(10_000);
    await waitFor(element(by.id("circleSettingsVisibility")).atIndex(0))
      .toExist()
      .withTimeout(10_000);
    await waitFor(element(by.id("visibilityOptionPublic")))
      .toExist()
      .withTimeout(10_000);
    await goBack(by.id("circleSettingsAccessScreen"));
    await waitFor(element(by.id("circleSettingsAccessRow")))
      .toBeVisible()
      .withTimeout(10_000);

    await confirmCircleDangerAction("circleSettingsDelete", "Delete");

    await waitFor(element(by.id(`circleRow-${slug}`)))
      .not.toExist()
      .withTimeout(HYDRATION_TIMEOUT);
  }, 300_000);
});

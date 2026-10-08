const { by, element, expect, waitFor } = require("detox");
const { openComposerFromAccessory, openFrens } = require("./flows");
const {
  chooseContextMenuItem,
  ensureLoggedIn,
  goBack,
  tapAlertButton,
  tapNative,
  typeInComposer,
  uniqueSuffix,
} = require("./helpers");

describe("composer", () => {
  beforeAll(async () => {
    await ensureLoggedIn();
  });

  it("creates a conversation in Frens from the circle accessory, lands on it, and deletes it", async () => {
    const suffix = uniqueSuffix();
    const title = `Detox Post ${suffix}`;
    const body = `Hello from detox ${suffix}`;

    await openFrens();
    await openComposerFromAccessory("frens");

    await element(by.id("composerTitleInput")).tap();
    await element(by.id("composerTitleInput")).typeText(title);

    await waitFor(element(by.id("composerBodyInput")))
      .toExist()
      .withTimeout(10_000);
    await typeInComposer("Write something...", body);

    await tapNative(by.label("Post conversation"));
    await waitFor(element(by.id("conversationRepliesList")))
      .toExist()
      .withTimeout(30_000);
    await waitFor(element(by.text(body)))
      .toBeVisible()
      .withTimeout(15_000);
    await expect(element(by.text(title).withAncestor(by.id("conversationRepliesList")))).toExist();

    await goBack(by.id("conversationRepliesList"));
    await waitFor(element(by.text(title)))
      .toBeVisible()
      .withTimeout(30_000);
    await chooseContextMenuItem(by.text(title), "Delete conversation");
    await tapAlertButton("Delete");

    await waitFor(element(by.text(title)))
      .not.toExist()
      .withTimeout(30_000);
  }, 300_000);
});

const { by, element, expect, waitFor } = require("detox");
const { signOut } = require("./flows");
const { HOME, ensureLoggedIn, openTab, waitForHome } = require("./helpers");

describe("auth", () => {
  it("logs in via email OTP and lands on home", async () => {
    await ensureLoggedIn();

    await signOut();

    await ensureLoggedIn();

    await expect(element(HOME)).toExist();
    await openTab("Inbox");
    await waitFor(element(by.label("Filter notifications")).atIndex(0))
      .toExist()
      .withTimeout(15_000);

    await openTab("Home");
    await waitForHome(15_000);

    await waitFor(element(by.text("Reintersect")).atIndex(0))
      .toExist()
      .withTimeout(15_000);
    await waitFor(element(by.id("homeCirclesHeader")))
      .toExist()
      .withTimeout(15_000);
    await waitFor(element(by.id("homePeopleHeader")))
      .toExist()
      .withTimeout(15_000);
  });
});

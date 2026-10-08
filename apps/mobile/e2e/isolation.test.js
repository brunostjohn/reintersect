const { by, element, expect, waitFor } = require("detox");
const { signOut } = require("./flows");
const { becomesVisible, ensureLoggedIn, signInWithOtp, waitForHome } = require("./helpers");

const signIn = async (email) => {
  await signInWithOtp(email);

  if (await becomesVisible(by.id("pickOrgRow"), 5000)) {
    await element(by.id("pickOrgRow").and(by.label("Reintersect"))).tap();
  }

  await waitForHome();
  await waitFor(element(by.text("Reintersect")).atIndex(0))
    .toExist()
    .withTimeout(15_000);
};

describe("account isolation", () => {
  it("does not show a previous account's private circle after switching users", async () => {
    await ensureLoggedIn();
    await waitFor(element(by.id("circleRow-frens")))
      .toExist()
      .withTimeout(20_000);

    await signOut();
    await signIn("fabia@reintersect.com");
    await waitFor(element(by.id("circleRow-fabia-only")))
      .toExist()
      .withTimeout(20_000);
    await expect(element(by.id("circleRow-frens"))).not.toExist();

    await signOut();
    await signIn("brunost.john@icloud.com");
    await waitFor(element(by.id("circleRow-frens")))
      .toExist()
      .withTimeout(20_000);
    await expect(element(by.id("circleRow-fabia-only"))).not.toExist();
  }, 300_000);
});

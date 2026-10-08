const { by, element, waitFor } = require("detox");
const { switchWorkspace } = require("./flows");
const { becomesPresent, ensureLoggedIn } = require("./helpers");

describe("workspace switching", () => {
  beforeAll(async () => {
    await ensureLoggedIn();
  });

  it("isolates the Home circle list when changing workspaces", async () => {
    if (!(await becomesPresent(by.id("circleRow-frens"), 5000))) {
      await switchWorkspace("Reintersect");
    }
    await waitFor(element(by.id("circleRow-frens")))
      .toExist()
      .withTimeout(20_000);

    await switchWorkspace("Sandbox");

    await waitFor(element(by.text("Sandbox")).atIndex(0))
      .toExist()
      .withTimeout(20_000);
    await waitFor(element(by.id("circleRow-frens")))
      .not.toExist()
      .withTimeout(20_000);

    await switchWorkspace("Reintersect");

    await waitFor(element(by.text("Reintersect")).atIndex(0))
      .toExist()
      .withTimeout(20_000);
    await waitFor(element(by.id("circleRow-frens")))
      .toExist()
      .withTimeout(20_000);
  }, 300_000);
});

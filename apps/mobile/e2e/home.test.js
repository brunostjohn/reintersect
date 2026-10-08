const { by, element, expect, waitFor } = require("detox");
const {
  HOME,
  HYDRATION_TIMEOUT,
  becomesPresent,
  ensureHome,
  goBack,
  revealOnHome,
} = require("./helpers");

describe("home", () => {
  beforeAll(async () => {
    await ensureHome();
  });

  it("shows the seeded circle and the admin-only rows", async () => {
    await expect(element(HOME)).toExist();

    await revealOnHome(by.id("circleRow-frens"));

    await revealOnHome(by.id("newCircleRow"));
    await revealOnHome(by.id("invitePersonRow"));
  });

  it("opens the Frens circle and navigates back home", async () => {
    await ensureHome();

    await revealOnHome(by.id("circleRow-frens"));
    await element(by.id("circleRow-frens")).tap();

    await waitFor(element(by.id("circleFeedList")))
      .toExist()
      .withTimeout(HYDRATION_TIMEOUT);

    await goBack(by.id("circleFeedList"));
    await waitFor(element(by.id("circleFeedList")))
      .not.toExist()
      .withTimeout(10_000);
    await waitFor(element(by.id("circleRow-frens")))
      .toBeVisible()
      .withTimeout(10_000);
  });

  it("hides the setup checklist and restores it from the account links", async () => {
    await ensureHome();

    if (await becomesPresent(by.id("homeShowSetupRow"), 5000)) {
      await revealOnHome(by.id("homeShowSetupRow"));
      await element(by.id("homeShowSetupRow")).tap();
    }
    if (!(await becomesPresent(by.id("homeSetup"), 10_000))) return;

    await revealOnHome(by.id("homeSetupHide"));
    await element(by.id("homeSetupHide")).tap();
    await waitFor(element(by.id("homeSetup")))
      .not.toExist()
      .withTimeout(10_000);

    await revealOnHome(by.id("homeShowSetupRow"));
    await element(by.id("homeShowSetupRow")).tap();
    await waitFor(element(by.id("homeSetup")))
      .toExist()
      .withTimeout(10_000);
  });
});

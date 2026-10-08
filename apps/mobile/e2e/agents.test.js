const { by, device, element, expect, waitFor } = require("detox");
const { becomesVisible, ensureLoggedIn, HYDRATION_TIMEOUT, tapNative } = require("./helpers");

describe("agents", () => {
  beforeAll(async () => {
    await ensureLoggedIn();
  });

  it("opens the Agents native tab and its available state", async () => {
    await tapNative(by.label(/^(Agents|Clankers|Meeseeks)$/));

    if (await becomesVisible(by.text("Agents are not available in this workspace."), 5000)) {
      await expect(element(by.text("Agents are not available in this workspace."))).toBeVisible();
      return;
    }

    await waitFor(element(by.id("agentConversationList")))
      .toExist()
      .withTimeout(HYDRATION_TIMEOUT);
    await expect(element(by.label("New conversation")).atIndex(0)).toExist();
    await device.takeScreenshot("agents-list-ready");

    const seededConversation = by.id("agentConversationRow-ltcvsharedcircle");
    await waitFor(element(seededConversation))
      .toBeVisible()
      .whileElement(by.id("agentConversationList"))
      .scroll(300, "down");
    await element(seededConversation).tap();
    await waitFor(element(by.id("agentTranscript")))
      .toExist()
      .withTimeout(HYDRATION_TIMEOUT);
    await expect(element(by.label("Conversation actions")).atIndex(0)).toExist();
    await expect(element(by.id("agentPromptInput"))).toExist();
    await device.takeScreenshot("agent-transcript-ready");

    await tapNative(by.id("agentPromptInput"));
    await expect(element(by.id("agentPromptInput"))).toExist();
    await device.takeScreenshot("agent-transcript-keyboard");
  });
});

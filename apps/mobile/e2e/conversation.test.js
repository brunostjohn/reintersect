const { by, element, waitFor } = require("detox");
const { deleteOwnReply, openSeededConversation, postReply } = require("./flows");
const { becomesPresent, ensureLoggedIn, tapNative, uniqueSuffix } = require("./helpers");

describe("conversation", () => {
  beforeAll(async () => {
    await ensureLoggedIn();
  });

  it("opens Test Post 200, replies, and drives the thread-target chip", async () => {
    await openSeededConversation();

    const subscribeSettled =
      (await becomesPresent(by.label("Subscribe to this conversation"), 5000)) ||
      (await becomesPresent(by.label("Unsubscribe from this conversation"), 5000));
    if (!subscribeSettled) {
      throw new Error("Header rendered neither Subscribe nor Unsubscribe");
    }

    const replyCard = await postReply(`detox thread ${uniqueSuffix()}`);

    await tapNative(by.id("replyInThreadButton").withAncestor(replyCard));

    await waitFor(element(by.id("threadReplyContextBar")))
      .toExist()
      .withTimeout(10_000);
    await tapNative(by.id("clearThreadTargetButton"));
    await waitFor(element(by.id("threadReplyContextBar")))
      .not.toExist()
      .withTimeout(10_000);

    await deleteOwnReply(replyCard);
  }, 300_000);
});

const { by, element, waitFor } = require("detox");
const { openPersonThread } = require("./flows");
const {
  becomesPresent,
  chooseContextMenuItem,
  dismissMenu,
  ensureLoggedIn,
  tapAlertButton,
  tapNative,
  typeInComposer,
  uniqueSuffix,
} = require("./helpers");

describe("dms", () => {
  beforeAll(async () => {
    await ensureLoggedIn();
  });

  const message = `detox dm ${uniqueSuffix()}`;
  const editSuffix = " edited";
  const editedMessage = `${message}${editSuffix}`;
  const messageRow = (text) => by.text(text).withAncestor(by.id("dmThreadList"));

  const ensureMessageOnScreen = async (matcher) => {
    if (await becomesPresent(matcher, 3000)) return;
    await ensureLoggedIn();
    await openPersonThread("Austin Powers");
    await waitFor(element(matcher).atIndex(0)).toExist().withTimeout(20_000);
  };

  it("opens the Austin Powers thread and sends a message", async () => {
    await openPersonThread("Austin Powers");

    await waitFor(element(by.id("dmThreadList")))
      .toExist()
      .withTimeout(20_000);

    await typeInComposer("Type a message", message);
    await tapNative(by.id("dmSendButton"));
    await waitFor(element(messageRow(message)))
      .toBeVisible()
      .withTimeout(15_000);
  });

  it("edits its own message from the long-press menu", async () => {
    await ensureMessageOnScreen(messageRow(message));

    await chooseContextMenuItem(messageRow(message), "Edit message");

    await waitFor(element(by.label("Save")))
      .toExist()
      .withTimeout(20_000);

    const editor = element(by.type("EnrichedInputTextView").and(by.text(message))).atIndex(0);
    await editor.tap({ x: 320, y: 16 });
    await editor.typeText(editSuffix);
    await tapNative(by.label("Save"));

    await waitFor(element(messageRow(editedMessage)).atIndex(0))
      .toExist()
      .withTimeout(15_000);
  });

  it("deletes its own message from the long-press menu", async () => {
    await ensureLoggedIn();
    await openPersonThread("Austin Powers");
    await waitFor(element(by.id("dmThreadList")))
      .toExist()
      .withTimeout(20_000);
    const target = (await becomesPresent(messageRow(editedMessage), 10_000))
      ? editedMessage
      : message;
    await ensureMessageOnScreen(messageRow(target));

    await chooseContextMenuItem(messageRow(target), "Delete message");

    await tapAlertButton("Delete");

    await waitFor(element(messageRow(target)))
      .not.toExist()
      .withTimeout(15_000);
  });

  it("offers photo and file attachments from the attach button", async () => {
    await waitFor(element(by.id("dmAttachButton")))
      .toExist()
      .withTimeout(10_000);
    await tapNative(by.id("dmAttachButton"));

    await waitFor(element(by.text("Photo")))
      .toBeVisible()
      .withTimeout(10_000);
    await waitFor(element(by.text("File")))
      .toBeVisible()
      .withTimeout(10_000);

    await dismissMenu();
    await waitFor(element(by.text("Photo")))
      .not.toBeVisible()
      .withTimeout(10_000);
  });
});

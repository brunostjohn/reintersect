const { by, device, element, waitFor } = require("detox");
const {
  COMPOSER_URL,
  HYDRATION_TIMEOUT,
  becomesPresent,
  becomesVisible,
  chooseContextMenuItem,
  ensureHome,
  frameCenter,
  revealOnHome,
  tapAlertButton,
  tapNative,
  tapScreenPoint,
  typeInComposer,
  waitForHome,
} = require("./helpers");

const SETTINGS_BUTTON_LABEL = "Workspace settings";
const REPLIES_LIST = by.id("conversationRepliesList");
const REPLY_VISIBLE_PERCENT = 50;
const REPLY_REVEAL_SWIPES = [1, 2, 3, 4, 5, 6];

const openPersonThread = async (name) => {
  await ensureHome();
  await revealOnHome(by.text(name));
  await element(by.text(name)).atIndex(0).tap();
};

const openSettings = async () => {
  await tapNative(by.label(SETTINGS_BUTTON_LABEL));
  await waitFor(element(by.id("settingsScreen")))
    .toExist()
    .withTimeout(15_000);
};

const signOut = async () => {
  await openSettings();
  if (!(await becomesVisible(by.id("settingsSignOutButton"), 3000))) {
    await waitFor(element(by.id("settingsSignOutButton")))
      .toBeVisible()
      .whileElement(by.id("settingsScreen"))
      .scroll(300, "down");
  }
  await element(by.id("settingsSignOutButton")).tap();
  await tapAlertButton("Sign out");
  await waitFor(element(by.id("loginEmailInput")))
    .toBeVisible()
    .withTimeout(20_000);
};

const switchWorkspace = async (name) => {
  await tapNative(by.id("workspaceSwitcherButton"));
  await tapNative(by.text(name));
};

const openFrens = async () => {
  await revealOnHome(by.id("circleRow-frens"));
  await element(by.id("circleRow-frens")).tap();
  await waitFor(element(by.id("circleFeedList")))
    .toExist()
    .withTimeout(HYDRATION_TIMEOUT);
};

const openSeededConversation = async () => {
  await openFrens();
  await waitFor(element(by.text("Test Post 200")))
    .toBeVisible()
    .whileElement(by.id("circleFeedList"))
    .scroll(400, "down", Number.NaN, 0.5);
  await element(by.text("Test Post 200")).tap();

  await waitFor(element(by.id("postBlock")))
    .toExist()
    .withTimeout(15_000);
  await waitFor(element(by.id("conversationRepliesList")))
    .toExist()
    .withTimeout(HYDRATION_TIMEOUT);
};

const BLOCKS_PLAYGROUND_POSTS = {
  poll: "blocksplaypost0100000000",
  approval: "blocksplaypost0200000000",
  pullRequest: "blocksplaypost0300000000",
  closedVote: "blocksplaypost0400000000",
};

const revealInPost = async (matcher) => {
  await waitFor(element(matcher).atIndex(0)).toExist().withTimeout(HYDRATION_TIMEOUT);
  if (await becomesVisible(matcher, 1000)) return;
  await waitFor(element(matcher).atIndex(0))
    .toBeVisible()
    .whileElement(REPLIES_LIST)
    .scroll(200, "down", Number.NaN, 0.5);
};

const openBlocksPlaygroundPost = async (key, blockTitle) => {
  await ensureHome();
  await device.openURL({
    url: `com.reintersect.mobile:///conversation/${BLOCKS_PLAYGROUND_POSTS[key]}`,
  });
  await revealInPost(by.text(blockTitle));
};

const replyCardFor = (text) =>
  by.type("RNIContextMenuView").withDescendant(by.text(text)).withAncestor(REPLIES_LIST);

const replyOnScreen = async (replyCard, timeout) => {
  try {
    await waitFor(element(replyCard).atIndex(0))
      .toBeVisible(REPLY_VISIBLE_PERCENT)
      .withTimeout(timeout);
    return true;
  } catch {
    return false;
  }
};

const describeRepliesList = async () => {
  const attributes = await element(REPLIES_LIST)
    .atIndex(0)
    .getAttributes()
    .catch(() => ({}));
  return JSON.stringify({
    contentOffset: attributes.contentOffset,
    frame: attributes.frame,
    replyCards: await becomesPresent(by.id("replyCard"), 0),
  });
};

const revealReply = async (replyCard) => {
  if (await replyOnScreen(replyCard, 3000)) return;
  await element(REPLIES_LIST)
    .atIndex(0)
    .scrollTo("bottom", Number.NaN, 0.35)
    .catch(() => undefined);
  if (await replyOnScreen(replyCard, 3000)) return;
  for (const _swipe of REPLY_REVEAL_SWIPES) {
    await element(REPLIES_LIST)
      .atIndex(0)
      .swipe("up", "slow", 0.3, 0.5, 0.6)
      .catch(() => undefined);
    if (await replyOnScreen(replyCard, 1500)) return;
  }
  throw new Error(`Reply never came on screen: ${await describeRepliesList()}`);
};

const postReply = async (text) => {
  await typeInComposer("Leave a reply...", text);
  await tapNative(by.id("sendReplyButton"));
  const replyCard = replyCardFor(text);
  await revealReply(replyCard);
  return replyCard;
};

const deleteOwnReply = async (replyCard) => {
  await revealReply(replyCard);
  await chooseContextMenuItem(replyCard, "Delete reply");
  await tapAlertButton("Delete");
  await waitFor(element(replyCard)).not.toExist().withTimeout(15_000);
};

const openComposerFromAccessory = async (circleSlug) => {
  await waitFor(element(by.id("circleComposeButton")).atIndex(0))
    .toExist()
    .withTimeout(30_000);
  const attributes = await element(by.id("circleComposeButton")).getAttributes();
  const candidates = "elements" in attributes ? attributes.elements : [attributes];
  const accessory = candidates.reduce((widest, candidate) =>
    candidate.frame.width > widest.frame.width ? candidate : widest,
  );
  await tapScreenPoint(frameCenter(accessory.frame));

  if (await becomesVisible(by.id("composerTitleInput"), 10_000)) return;
  await device.openURL({ url: `${COMPOSER_URL}?circleSlug=${circleSlug}` });
  await waitFor(element(by.id("composerTitleInput")))
    .toBeVisible()
    .withTimeout(10_000);
};

const closeComposerDiscarding = async () => {
  await tapNative(by.label("Close composer"));
  if (await becomesVisible(by.text("Discard"), 5000)) {
    await tapAlertButton("Discard");
  }
  await waitFor(element(by.id("composerTitleInput")))
    .not.toExist()
    .withTimeout(10_000);
};

const createCircle = async ({ name, visibility = "public" }) => {
  await ensureHome();
  await revealOnHome(by.id("newCircleRow"));
  await element(by.id("newCircleRow")).tap();

  await waitFor(element(by.id("newCircleNameInput")))
    .toBeVisible()
    .withTimeout(10_000);

  await element(by.id("newCircleEmojiButton")).tap();
  await waitFor(element(by.id("emojiCell-grinning")).atIndex(0))
    .toBeVisible()
    .withTimeout(10_000);
  await element(by.id("emojiCell-grinning")).atIndex(0).tap();

  await element(by.id("newCircleNameInput")).tap();
  await element(by.id("newCircleNameInput")).typeText(name);

  if (visibility === "private") {
    await element(by.id("visibilityOptionPrivate")).tap();
  }

  await tapNative(by.label("Create circle"));

  await waitFor(element(by.id("circleHero")))
    .toExist()
    .withTimeout(HYDRATION_TIMEOUT);
};

const openCircleSettings = async () => {
  await tapNative(by.label("More circle actions"), 15_000);
  const settingsItem = (await becomesPresent(by.text("Edit circle"), 5000))
    ? "Edit circle"
    : "Circle settings";
  await tapNative(by.text(settingsItem));
  await waitFor(element(by.id("circleSettingsScreen")))
    .toExist()
    .withTimeout(15_000);
};

const confirmCircleDangerAction = async (rowTestId, alertLabel) => {
  await waitFor(element(by.id(rowTestId)))
    .toBeVisible(75)
    .whileElement(by.id("circleSettingsScreen"))
    .scroll(250, "down", Number.NaN, 0.3);
  await tapNative(by.id(rowTestId));
  await tapAlertButton(alertLabel);
  await waitForHome(15_000);
};

module.exports = {
  closeComposerDiscarding,
  confirmCircleDangerAction,
  createCircle,
  deleteOwnReply,
  openCircleSettings,
  openComposerFromAccessory,
  openBlocksPlaygroundPost,
  openFrens,
  openPersonThread,
  openSeededConversation,
  openSettings,
  postReply,
  revealInPost,
  signOut,
  switchWorkspace,
};

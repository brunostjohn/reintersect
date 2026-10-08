const { by, device, element, waitFor } = require("detox");

const ADMIN_EMAIL = "brunost.john@icloud.com";
const DEV_OTP = "111111";

const HOME_TIMEOUT = 30_000;
const HYDRATION_TIMEOUT = 20_000;

const HOME = by.id("homeBrowseScreen");
const COMPOSER_URL = "com.reintersect.mobile:///composer";
const BACK_BUTTONS = [by.id("BackButton"), by.label("Back")];
const TAB_BAR = by.type("UITabBar");
const BAR_TYPES = ["UINavigationBar", "UIToolbar", "UITabBar"];
const MENU_CONTAINER = by.type("_UIContextMenuContainerView");
const ROOT_VIEW = by.type("RCTSurfaceHostingProxyRootView");
const PRESENTATION_VIEW = by.type("UIDropShadowView");
const TRANSITION_VIEW = by.type("UITransitionView");
const TRANSITION_INDEXES = [0, 1, 2];
const LONG_PRESS_MS = 1500;
const NAVIGATION_BAR = by.type("UINavigationBar");
const MENU_DISMISS_INSET = { x: 40, y: 20 };

const uniqueSuffix = () => `${Date.now()}`;

const becomesVisible = async (matcher, timeout) => {
  try {
    await waitFor(element(matcher).atIndex(0)).toBeVisible().withTimeout(timeout);
    return true;
  } catch {
    return false;
  }
};

const becomesPresent = async (matcher, timeout) => {
  try {
    await waitFor(element(matcher).atIndex(0)).toExist().withTimeout(timeout);
    return true;
  } catch {
    return false;
  }
};

const frameCenter = ({ x, y, width, height }) => ({
  x: Math.round(x + width / 2),
  y: Math.round(y + height / 2),
});

const succeeds = async (action) => {
  try {
    await action();
    return true;
  } catch {
    return false;
  }
};

const centerOf = async (matcher) => {
  const { frame } = await element(matcher).atIndex(0).getAttributes();
  return frameCenter(frame);
};

const screenLayers = () => [
  element(MENU_CONTAINER).atIndex(0),
  element(ROOT_VIEW).atIndex(0),
  element(PRESENTATION_VIEW).atIndex(0),
  ...TRANSITION_INDEXES.map((index) => element(TRANSITION_VIEW).atIndex(index)),
];

const barLayers = (matcher) =>
  BAR_TYPES.map((type) => element(by.type(type).withDescendant(matcher)).atIndex(0));

const gestureAtPoint = async ({ layers, point, gesture }) => {
  for (const layer of layers) {
    const performed = await succeeds(async () => {
      const { frame } = await layer.getAttributes();
      await gesture(layer, {
        x: Math.round(point.x - frame.x),
        y: Math.round(point.y - frame.y),
      });
    });
    if (performed) return true;
  }
  return false;
};

const tapScreenPoint = async (point, layers = screenLayers()) => {
  const tapped = await gestureAtPoint({
    layers,
    point,
    gesture: (layer, at) => layer.tap(at),
  });
  if (!tapped) throw new Error(`No in-process layer could tap ${JSON.stringify(point)}`);
};

const tapNative = async (matcher, timeout = 10_000) => {
  await waitFor(element(matcher).atIndex(0)).toExist().withTimeout(timeout);
  const target = element(matcher).atIndex(0);
  const { frame, hittable } = await target.getAttributes();
  if (hittable && (await succeeds(() => target.tap()))) return;
  await tapScreenPoint(frameCenter(frame), [...barLayers(matcher), ...screenLayers()]);
};

const dismissMenu = async () => {
  const attributes = await element(NAVIGATION_BAR).getAttributes();
  const bars = "elements" in attributes ? attributes.elements : [attributes];
  const onScreen = bars.filter((bar) => bar.visible !== false && bar.frame.x >= 0);
  const { frame } = (onScreen.length > 0 ? onScreen : bars).reduce((top, bar) =>
    bar.frame.y < top.frame.y ? bar : top,
  );
  await tapScreenPoint({
    x: Math.round(frame.x + MENU_DISMISS_INSET.x),
    y: Math.round(frame.y + MENU_DISMISS_INSET.y),
  });
};

const goBack = async (screen) => {
  for (const matcher of BACK_BUTTONS) {
    if (await becomesPresent(matcher, 2000)) {
      await tapNative(matcher);
      return;
    }
  }
  await element(screen).atIndex(0).swipe("right", "fast", 0.7, 0.02, 0.5);
};

const openTab = async (label) => tapNative(by.label(label).withAncestor(TAB_BAR));

const waitForHome = async (timeout = HOME_TIMEOUT) => {
  await waitFor(element(HOME)).toExist().withTimeout(timeout);
};

const signInWithOtp = async (email) => {
  await element(by.id("loginEmailInput")).tap();
  await element(by.id("loginEmailInput")).typeText(email);
  await element(by.id("loginContinueButton")).tap();

  await tapNative(by.id("otpInput"), 20_000);
  await element(by.id("otpInput")).typeText(DEV_OTP);
};

const handlePickOrg = async () => {
  if (await becomesVisible(by.id("pickOrgRow"), 5000)) {
    await element(by.id("pickOrgRow")).atIndex(0).tap();
  }
};

const ensureLoggedIn = async () => {
  await device.launchApp({
    newInstance: true,
    permissions: { notifications: "YES", photos: "YES" },
  });

  if (await becomesPresent(HOME, 15_000)) return;

  if (await becomesVisible(by.id("loginEmailInput"), 5000)) {
    await signInWithOtp(ADMIN_EMAIL);
  }

  await handlePickOrg();
  await waitForHome();
};

const ensureHome = async () => {
  await ensureLoggedIn();
};

const revealOnHome = async (matcher) => {
  await waitFor(element(matcher).atIndex(0)).toExist().withTimeout(HOME_TIMEOUT);
  if (await becomesVisible(matcher, 1000)) return;
  await element(HOME).scrollTo("top");
  if (await becomesVisible(matcher, 1000)) return;
  await waitFor(element(matcher).atIndex(0)).toBeVisible().whileElement(HOME).scroll(200, "down");
};

const typeInComposer = async (_visibleLabel, text) => {
  await tapNative(by.type("EnrichedInputTextView"));
  await element(by.type("EnrichedInputTextView")).atIndex(0).replaceText(text);
};

const tapAlertButton = async (label) => {
  await waitFor(element(by.text(label)).atIndex(0))
    .toBeVisible()
    .withTimeout(5000);
  await element(by.text(label)).atIndex(0).tap();
};

const longPressAtCenter = async (matcher) => {
  const point = await centerOf(matcher);
  const pressed = await gestureAtPoint({
    layers: screenLayers(),
    point,
    gesture: (layer, at) => layer.longPress(at, LONG_PRESS_MS),
  });
  if (!pressed) throw new Error(`No in-process layer could long-press ${JSON.stringify(point)}`);
};

const openContextMenu = async (matcher, itemText) => {
  const presses = [
    () =>
      element(matcher)
        .atIndex(0)
        .longPress(LONG_PRESS_MS)
        .catch(() => undefined),
    () => longPressAtCenter(matcher),
    () => longPressAtCenter(matcher),
  ];
  for (const press of presses) {
    await press();
    if (await becomesPresent(by.text(itemText), 3000)) return;
  }
  throw new Error(`Menu never showed "${itemText}"`);
};

const chooseContextMenuItem = async (matcher, itemText) => {
  await openContextMenu(matcher, itemText);
  await tapNative(by.text(itemText));
};

module.exports = {
  ADMIN_EMAIL,
  COMPOSER_URL,
  DEV_OTP,
  HOME,
  HOME_TIMEOUT,
  HYDRATION_TIMEOUT,
  becomesPresent,
  becomesVisible,
  chooseContextMenuItem,
  dismissMenu,
  ensureHome,
  ensureLoggedIn,
  frameCenter,
  goBack,
  openContextMenu,
  openTab,
  revealOnHome,
  signInWithOtp,
  tapAlertButton,
  tapNative,
  tapScreenPoint,
  typeInComposer,
  uniqueSuffix,
  waitForHome,
};

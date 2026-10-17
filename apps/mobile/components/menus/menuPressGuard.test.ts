/// <reference types="jest" />

import {
  afterMenusClose,
  guardMenuPress,
  MENU_CLOSE_TIMEOUT_MS,
  MENU_RELEASE_COMMIT_WAIT_MS,
  MENU_RELEASE_LIFT_MS,
  markDropdownClosed,
  markDropdownOpen,
  markMenuClosed,
  markMenuOpen,
  menuTouchCancelled,
  menuTouchEnded,
  menuTouchStarted,
  whenMenusClose,
} from "./menuPressGuard";

const TOUCH_DOWN = 1000;

const flushMicrotasks = () => Promise.resolve();

const release = async (heldMs: number) => {
  menuTouchEnded(TOUCH_DOWN + heldMs);
  await flushMicrotasks();
};

beforeEach(() => {
  jest.useFakeTimers({ doNotFake: ["queueMicrotask"] });
});

afterEach(() => {
  markMenuClosed("row-a");
  markMenuClosed("row-b");
  markDropdownClosed("dropdown-a");
  menuTouchCancelled();
  jest.runOnlyPendingTimers();
  jest.useRealTimers();
});

it("passes a tap straight through while no menu is open", () => {
  const onPress = jest.fn();

  guardMenuPress(onPress)("event");

  expect(onPress).toHaveBeenCalledWith("event");
});

it("drops the release of the touch that opened a menu", () => {
  const onPress = jest.fn();
  const press = guardMenuPress(onPress);

  markMenuOpen("row-a");
  press();

  expect(onPress).not.toHaveBeenCalled();
});

it("lets taps through again once the menu has closed", () => {
  const onPress = jest.fn();
  const press = guardMenuPress(onPress);

  markMenuOpen("row-a");
  press();
  markMenuClosed("row-a");
  press();

  expect(onPress).toHaveBeenCalledTimes(1);
});

it("keeps guarding while another menu is still open", () => {
  const onPress = jest.fn();

  markMenuOpen("row-a");
  markMenuOpen("row-b");
  markMenuClosed("row-a");
  guardMenuPress(onPress)();

  expect(onPress).not.toHaveBeenCalled();
});

it("runs a quick tap on a menu trigger in the same task as its release", async () => {
  const onPress = jest.fn();

  menuTouchStarted(TOUCH_DOWN);
  guardMenuPress(onPress)("event");
  await release(MENU_RELEASE_LIFT_MS - 1);

  expect(onPress).toHaveBeenCalledWith("event");
});

it("drops a long release that the menu lifts on", async () => {
  const onPress = jest.fn();

  menuTouchStarted(TOUCH_DOWN);
  guardMenuPress(onPress)();
  await release(MENU_RELEASE_LIFT_MS + 250);
  markMenuOpen("row-a");
  jest.advanceTimersByTime(MENU_RELEASE_COMMIT_WAIT_MS);

  expect(onPress).not.toHaveBeenCalled();
});

it("drops a long release even when the menu opened and closed within the wait", async () => {
  const onPress = jest.fn();

  menuTouchStarted(TOUCH_DOWN);
  guardMenuPress(onPress)();
  await release(MENU_RELEASE_LIFT_MS + 250);
  markMenuOpen("row-a");
  markMenuClosed("row-a");
  jest.advanceTimersByTime(MENU_RELEASE_COMMIT_WAIT_MS);

  expect(onPress).not.toHaveBeenCalled();
});

it("presses a long hold that never lifts a menu once the wait has passed", async () => {
  const onPress = jest.fn();

  menuTouchStarted(TOUCH_DOWN);
  guardMenuPress(onPress)();
  await release(MENU_RELEASE_LIFT_MS + 100);

  expect(onPress).not.toHaveBeenCalled();

  jest.advanceTimersByTime(MENU_RELEASE_COMMIT_WAIT_MS);

  expect(onPress).toHaveBeenCalledTimes(1);
});

it("treats a release recorded before the press as the same release", async () => {
  const onPress = jest.fn();

  menuTouchStarted(TOUCH_DOWN);
  menuTouchEnded(TOUCH_DOWN + MENU_RELEASE_LIFT_MS + 250);
  guardMenuPress(onPress)();
  await flushMicrotasks();
  markMenuOpen("row-a");
  jest.advanceTimersByTime(MENU_RELEASE_COMMIT_WAIT_MS);

  expect(onPress).not.toHaveBeenCalled();
});

it("persists a pooled press event before deferring it", async () => {
  const persist = jest.fn();
  const onPress = jest.fn();

  menuTouchStarted(TOUCH_DOWN);
  guardMenuPress(onPress)({ persist });
  await release(10);

  expect(persist).toHaveBeenCalledTimes(1);
  expect(onPress).toHaveBeenCalledWith({ persist });
});

it("runs a press straight away once its touch has fully ended", async () => {
  const onPress = jest.fn();

  menuTouchStarted(TOUCH_DOWN);
  await release(MENU_RELEASE_LIFT_MS + 250);
  guardMenuPress(onPress)();

  expect(onPress).toHaveBeenCalledTimes(1);
});

it("holds a confirm until the open menu reports it has hidden", () => {
  const confirm = jest.fn();

  markMenuOpen("row-a");
  afterMenusClose(confirm);

  expect(confirm).not.toHaveBeenCalled();

  markMenuClosed("row-a");

  expect(confirm).toHaveBeenCalledTimes(1);
});

it("shows a confirm straight away once the menu has hidden", () => {
  const confirm = jest.fn();

  markMenuOpen("row-a");
  markMenuClosed("row-a");
  afterMenusClose(confirm);

  expect(confirm).toHaveBeenCalledTimes(1);
});

it("holds a confirm while a dropdown is still dismissing", () => {
  const confirm = jest.fn();

  markDropdownOpen("dropdown-a");
  afterMenusClose(confirm);
  jest.advanceTimersByTime(MENU_CLOSE_TIMEOUT_MS - 1);

  expect(confirm).not.toHaveBeenCalled();

  markDropdownClosed("dropdown-a");

  expect(confirm).toHaveBeenCalledTimes(1);
});

it("waits for every open menu before showing a confirm", () => {
  const confirm = jest.fn();

  markMenuOpen("row-a");
  markDropdownOpen("dropdown-a");
  afterMenusClose(confirm);
  markMenuClosed("row-a");

  expect(confirm).not.toHaveBeenCalled();

  markDropdownClosed("dropdown-a");

  expect(confirm).toHaveBeenCalledTimes(1);
});

it("shows a held confirm once if the menu never reports hiding", () => {
  const confirm = jest.fn();

  markMenuOpen("row-a");
  afterMenusClose(confirm);
  jest.advanceTimersByTime(MENU_CLOSE_TIMEOUT_MS);

  expect(confirm).toHaveBeenCalledTimes(1);

  markMenuClosed("row-a");

  expect(confirm).toHaveBeenCalledTimes(1);
});

it("shows a confirm right away when no menu is open", () => {
  const confirm = jest.fn();

  afterMenusClose(confirm);

  expect(confirm).toHaveBeenCalledTimes(1);
});

it("runs a menu item's action once its menu has hidden", () => {
  const action = jest.fn();

  markDropdownOpen("dropdown-a");
  whenMenusClose(action)();

  expect(action).not.toHaveBeenCalled();

  markDropdownClosed("dropdown-a");
  markDropdownClosed("dropdown-a");

  expect(action).toHaveBeenCalledTimes(1);
});

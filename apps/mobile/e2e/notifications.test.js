const { by, device, element, expect, waitFor } = require("detox");
const {
  becomesPresent,
  becomesVisible,
  dismissMenu,
  ensureLoggedIn,
  goBack,
  openContextMenu,
  openTab,
  tapNative,
} = require("./helpers");

const FILTER_MENU = by.label("Filter notifications");
const ROW = by.id("notificationRow");
const FILTERED_EMPTY = by.id("inboxFilteredEmptyState");
const POLL_MS = 500;
const UNREAD_PREFIX = "unread, ";

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const holds = (assertion) =>
  assertion.then(
    () => true,
    () => false,
  );

const renderedRows = async () => {
  try {
    const attributes = await element(ROW).getAttributes();
    return "elements" in attributes ? attributes.elements : [attributes];
  } catch {
    return [];
  }
};

const escapeRegExp = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const rowLabelled = (label) => {
  const stable = label.startsWith(UNREAD_PREFIX) ? label.slice(UNREAD_PREFIX.length) : label;
  return ROW.and(by.label(new RegExp(`^(${UNREAD_PREFIX})?${escapeRegExp(stable)}$`)));
};

const visibleRowNow = async () => {
  for (const { label, visible } of await renderedRows()) {
    const row = rowLabelled(label);
    if (visible && (await holds(expect(element(row).atIndex(0)).toBeVisible()))) return row;
  }
  return undefined;
};

const settle = async ({ timeout, acceptEmpty }) => {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const row = await visibleRowNow();
    if (row) return row;
    if (acceptEmpty && (await holds(expect(element(FILTERED_EMPTY)).toExist()))) {
      return FILTERED_EMPTY;
    }
    await pause(POLL_MS);
  }
  return undefined;
};

const waitForVisibleRow = async (timeout) => {
  const row = await settle({ timeout, acceptEmpty: false });
  if (!row) throw new Error("No notification row came on screen");
  return row;
};

const rowsOrFilteredEmpty = async (timeout) =>
  (await settle({ timeout, acceptEmpty: true })) !== undefined;

const selectFilter = async (option) => {
  await tapNative(FILTER_MENU);
  await becomesVisible(by.text(option), 2000);
  await tapNative(by.text(option));
};

const expectStillOnInbox = async () => {
  await waitFor(element(FILTER_MENU).atIndex(0)).toExist().withTimeout(10_000);
  await waitForVisibleRow(30_000);
};

describe("notifications", () => {
  beforeAll(async () => {
    await ensureLoggedIn();
    await openTab("inbox");
    await device.disableSynchronization();
    await waitFor(element(FILTER_MENU).atIndex(0)).toExist().withTimeout(15_000);
    await waitForVisibleRow(60_000);
    await selectFilter("Unread");
    if (!(await rowsOrFilteredEmpty(90_000))) {
      throw new Error("Unread filter rendered neither rows nor the empty state");
    }
    await selectFilter("All");
    await waitForVisibleRow(30_000);
  }, 300_000);

  afterAll(async () => {
    await device.enableSynchronization();
  });

  it("toggles the Unread filter", async () => {
    await selectFilter("Unread");
    if (!(await rowsOrFilteredEmpty(30_000))) {
      throw new Error("Unread filter rendered neither rows nor the empty state");
    }

    await selectFilter("All");
    await waitForVisibleRow(20_000);
  });

  it("shows the Archived filter", async () => {
    await tapNative(FILTER_MENU);
    await waitFor(element(by.text("Archived")).atIndex(0))
      .toExist()
      .withTimeout(10_000);
    await waitFor(element(by.text("All")).atIndex(0))
      .toExist()
      .withTimeout(10_000);
    await dismissMenu();
    await waitFor(element(by.text("Archived")))
      .not.toExist()
      .withTimeout(10_000);
    await expectStillOnInbox();
  });

  it("toggles the Archived filter", async () => {
    await selectFilter("Archived");
    if (!(await rowsOrFilteredEmpty(30_000))) {
      throw new Error("Archived filter rendered neither rows nor the empty state");
    }

    await selectFilter("All");
    await waitForVisibleRow(30_000);
  });

  it("long-presses a row into a context menu with Archive, then dismisses it", async () => {
    const row = await waitForVisibleRow(20_000);
    await openContextMenu(row, "Archive");

    await dismissMenu();
    await waitFor(element(by.text("Archive")))
      .not.toExist()
      .withTimeout(10_000);

    if (!(await becomesPresent(FILTER_MENU, 3000))) {
      await goBack(by.id("conversationRepliesList"));
    }
    await expectStillOnInbox();
    await waitFor(element(row).atIndex(0)).toExist().withTimeout(10_000);
  });

  it("stays on the list after a swipe-right on a row", async () => {
    const row = await waitForVisibleRow(20_000);

    await element(row).atIndex(0).swipe("right", "slow", 0.9);

    await expectStillOnInbox();
  });
});

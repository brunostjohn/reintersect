import {
  ACTION_TIMEOUT_MS,
  BrowserOpError,
  COMPLETION_CAP_MS,
  CONSOLE_RING_SIZE,
  CONSOLE_TEXT_LIMIT,
  NAVIGATION_TIMEOUT_MS,
  NEW_CONSOLE_LIMIT,
  REQUEST_RING_SIZE,
  SETTLE_MS,
  SNAPSHOT_MAX_CHARS,
} from "./browser-protocol.mjs";

const DEFAULT_LOCALE = "en-US";
const DEFAULT_TIMEZONE = "UTC";
const DEVICE_SCALE_FACTOR = 2;

const contextLocale = (value) => {
  try {
    return Intl.getCanonicalLocales(value)[0] ?? DEFAULT_LOCALE;
  } catch {
    return DEFAULT_LOCALE;
  }
};

const contextTimezone = (value) => {
  if (!value) return DEFAULT_TIMEZONE;

  try {
    return new Intl.DateTimeFormat(DEFAULT_LOCALE, { timeZone: value }).resolvedOptions().timeZone;
  } catch {
    return DEFAULT_TIMEZONE;
  }
};

const pushCapped = (list, entry, cap) => {
  list.push(entry);
  if (list.length > cap) list.splice(0, list.length - cap);
};

const recordConsole = (tab, type, text) => {
  const entry = { type, text, at: new Date().toISOString() };

  pushCapped(tab.messages, entry, CONSOLE_RING_SIZE);
  pushCapped(tab.ring, entry, CONSOLE_RING_SIZE);
  pushCapped(tab.recent, entry, CONSOLE_RING_SIZE);
};

const isMainNavigation = (page, request) => {
  try {
    return request.isNavigationRequest() && request.frame() === page.mainFrame();
  } catch {
    return false;
  }
};

const trackRequests = (tab) => {
  const { page } = tab;

  page.on("request", (request) => {
    if (isMainNavigation(page, request)) {
      tab.messages.length = 0;
      tab.requests.length = 0;
    }

    const entry = { index: tab.nextRequestIndex, request, startedAt: Date.now() };

    tab.nextRequestIndex += 1;
    tab.requestEntries.set(request, entry);
    pushCapped(tab.requests, entry, REQUEST_RING_SIZE);
  });
  page.on("response", (response) => {
    const entry = tab.requestEntries.get(response.request());

    if (entry !== undefined) entry.response = response;
  });
  page.on("requestfinished", (request) => {
    const entry = tab.requestEntries.get(request);

    if (entry !== undefined) entry.finishedAt = Date.now();
  });
  page.on("requestfailed", (request) => {
    const entry = tab.requestEntries.get(request);

    if (entry === undefined) return;

    entry.failure = request.failure()?.errorText ?? "failed";
    entry.finishedAt = Date.now();
  });
};

const createTab = (session, page) => {
  const tab = {
    page,
    messages: [],
    ring: [],
    recent: [],
    requests: [],
    requestEntries: new WeakMap(),
    nextRequestIndex: 0,
    dialog: undefined,
    dialogWaiters: new Set(),
    needsFullSnapshot: true,
  };

  page.on("console", (message) => recordConsole(tab, message.type(), message.text()));
  page.on("pageerror", (error) => recordConsole(tab, "error", error.message ?? String(error)));
  page.on("framenavigated", (frame) => {
    if (frame === page.mainFrame()) tab.needsFullSnapshot = true;
  });
  page.on("dialog", (dialog) => {
    tab.dialog = {
      type: dialog.type(),
      message: dialog.message(),
      defaultValue: dialog.defaultValue(),
      dialog,
    };
    for (const wake of tab.dialogWaiters) wake();
  });
  page.on("close", () => {
    session.tabs = session.tabs.filter((candidate) => candidate !== tab);
    if (session.current === tab) session.current = session.tabs.at(-1);
  });
  trackRequests(tab);

  return tab;
};

export const tabForPage = (session, page) => {
  const existing = session.tabs.find((tab) => tab.page === page);

  if (existing !== undefined) return existing;

  const tab = createTab(session, page);

  session.tabs.push(tab);
  session.current ??= tab;

  return tab;
};

export const openContext = async (session) => {
  const context = await session.browser.newContext({
    viewport: { width: 1280, height: 800 },
    deviceScaleFactor: DEVICE_SCALE_FACTOR,
    colorScheme: "light",
    locale: contextLocale(process.env.REINTERSECT_BROWSER_LOCALE),
    timezoneId: contextTimezone(process.env.REINTERSECT_BROWSER_TIMEZONE),
  });

  context.setDefaultTimeout(ACTION_TIMEOUT_MS);
  context.setDefaultNavigationTimeout(NAVIGATION_TIMEOUT_MS);
  context.on("page", (page) => tabForPage(session, page));
  session.context = context;
  session.tabs = [];
  session.current = undefined;
};

export const raceAgainstDialog = async (tab, work) => {
  if (tab.dialog !== undefined) return { dialogOpened: true };

  const opened = Promise.withResolvers();
  const wake = () => opened.resolve({ dialogOpened: true });

  tab.dialogWaiters.add(wake);

  try {
    return await Promise.race([work().then((value) => ({ value })), opened.promise]);
  } finally {
    tab.dialogWaiters.delete(wake);
  }
};

export const captureSnapshot = async (tab, { full }) => {
  const outcome = await raceAgainstDialog(tab, () =>
    tab.page._snapshotForAI({ track: "response" }),
  );

  if (outcome.dialogOpened) {
    tab.needsFullSnapshot = true;
    return { text: "", kind: "unchanged" };
  }

  const snapshot = outcome.value;
  const wantsFull = full || tab.needsFullSnapshot || snapshot.incremental === undefined;

  tab.needsFullSnapshot = false;
  if (wantsFull) return { text: snapshot.full, kind: "full" };
  if (snapshot.incremental === "") return { text: "", kind: "unchanged" };

  return { text: snapshot.incremental, kind: "incremental" };
};

const indentOf = (line) => line.length - line.trimStart().length;

export const scopeSnapshot = ({ text, ref, depth }) => {
  const lines = text.split("\n");
  const start = ref === undefined ? 0 : lines.findIndex((line) => line.includes(`[ref=${ref}]`));

  if (start === -1) {
    throw new BrowserOpError(
      "STALE_REF",
      `Ref ${ref} not found in the current page snapshot, take a new snapshot`,
    );
  }

  const base = ref === undefined ? 0 : indentOf(lines[start]);
  const end =
    ref === undefined
      ? -1
      : lines.findIndex((line, index) => index > start && indentOf(line) <= base);
  const scoped = lines.slice(start, end === -1 ? lines.length : end);
  const limit = depth === undefined ? Number.POSITIVE_INFINITY : base + 2 * depth;

  return scoped.filter((line) => indentOf(line) <= limit).join("\n");
};

export const truncateSnapshot = (text) => {
  if (text.length <= SNAPSHOT_MAX_CHARS) return { text, truncated: false };

  const cut = text.lastIndexOf("\n", SNAPSHOT_MAX_CHARS);
  const kept = text.slice(0, cut > 0 ? cut : SNAPSHOT_MAX_CHARS);

  return {
    text: `${kept}\n[snapshot truncated: ${kept.length} of ${text.length} characters; pass ref or depth to BrowserSnapshot]`,
    truncated: true,
  };
};

export const refLocator = async (page, { ref, element }) => {
  const locator = page.locator(`aria-ref=${ref}`).describe(element ?? `ref ${ref}`);

  try {
    await locator._resolveSelector();
  } catch {
    throw new BrowserOpError(
      "STALE_REF",
      `Ref ${ref} not found in the current page snapshot, take a new snapshot`,
    );
  }

  return locator;
};

const settle = (tab) => {
  if (tab.dialog !== undefined) return new Promise((resolve) => setTimeout(resolve, SETTLE_MS));

  return tab.page
    .evaluate((ms) => new Promise((resolve) => setTimeout(resolve, ms)), SETTLE_MS)
    .catch(() => undefined);
};

export const waitForCompletion = async (tab, callback) => {
  const { page } = tab;
  const pending = new Set();
  const barrier = Promise.withResolvers();
  const state = { navigated: false };
  const finish = (request) => {
    pending.delete(request);
    if (pending.size === 0) barrier.resolve();
  };
  const onRequest = (request) => {
    pending.add(request);
    request.response().then(
      () => finish(request),
      () => finish(request),
    );
  };
  const onNavigated = (frame) => {
    if (frame !== page.mainFrame()) return;

    state.navigated = true;
    dispose();
    page
      .waitForLoadState("load", { timeout: COMPLETION_CAP_MS })
      .then(barrier.resolve, barrier.resolve);
  };
  const timer = setTimeout(() => {
    dispose();
    barrier.resolve();
  }, COMPLETION_CAP_MS);
  const dispose = () => {
    page.off("request", onRequest);
    page.off("requestfailed", finish);
    page.off("framenavigated", onNavigated);
    clearTimeout(timer);
  };

  page.on("request", onRequest);
  page.on("requestfailed", finish);
  page.on("framenavigated", onNavigated);

  try {
    const result = await callback();

    if (pending.size === 0 && !state.navigated) barrier.resolve();
    await barrier.promise;
    await settle(tab);

    return result;
  } finally {
    dispose();
  }
};

export const drainConsole = (tab) =>
  tab.recent
    .splice(0)
    .slice(-NEW_CONSOLE_LIMIT)
    .map(({ type, text }) => ({ type, text: text.slice(0, CONSOLE_TEXT_LIMIT) }));

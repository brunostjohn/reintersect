import { BrowserOpError, FIND_MATCH_LIMIT } from "./browser-protocol.mjs";
import { consoleOp, requestOp, requestsOp, screenshotOp } from "./browser-inspect.mjs";
import { runScriptFile, runScriptSource, serializeValue } from "./browser-scripts.mjs";
import {
  captureSnapshot,
  drainConsole,
  openContext,
  raceAgainstDialog,
  refLocator,
  scopeSnapshot,
  tabForPage,
  truncateSnapshot,
  waitForCompletion,
} from "./browser-session.mjs";

const invalid = (message) => {
  throw new BrowserOpError("INVALID_PARAMS", message);
};

const requireText = (params, key) =>
  typeof params[key] === "string" && params[key].length > 0
    ? params[key]
    : invalid(`${key} must be a non-empty string`);

const requireNumber = (params, key) =>
  Number.isFinite(params[key]) ? params[key] : invalid(`${key} must be a number`);

const target = (page, params) =>
  refLocator(page, { ref: requireText(params, "ref"), element: params.element });

const titleOf = (tab) =>
  raceAgainstDialog(tab, () => tab.page.title()).then(
    (outcome) => outcome.value ?? "",
    () => "",
  );

const listTabs = (session) =>
  Promise.all(
    session.tabs.map(async (tab, index) => ({
      index,
      url: tab.page.url(),
      title: await titleOf(tab),
      current: tab === session.current,
    })),
  );

const dialogSummary = ({ type, message, defaultValue }) => ({ type, message, defaultValue });

export const actionResult = async (session, options = {}) => {
  const tab = session.current;

  if (tab === undefined) {
    return {
      url: "",
      title: "",
      snapshot: "",
      snapshotKind: "unchanged",
      truncated: false,
      newConsoleMessages: [],
    };
  }

  const snapshot = await captureSnapshot(tab, { full: options.full === true });
  const scoped =
    options.scope === undefined
      ? snapshot.text
      : scopeSnapshot({ text: snapshot.text, ...options.scope });
  const { text, truncated } = truncateSnapshot(scoped);

  return {
    url: tab.page.url(),
    title: await titleOf(tab),
    snapshot: text,
    snapshotKind: snapshot.kind,
    truncated,
    newConsoleMessages: drainConsole(tab),
    ...(tab.dialog === undefined ? {} : { dialog: dialogSummary(tab.dialog) }),
    ...(session.tabs.length > 1 ? { tabs: await listTabs(session) } : {}),
  };
};

const act = async (session, work, options) => {
  const tab = session.current;
  const outcome = await raceAgainstDialog(tab, () =>
    waitForCompletion(tab, () => work(tab.page, tab)),
  );

  return { ...outcome.value, ...(await actionResult(session, options)) };
};

const ensureTab = async (session) => {
  if (session.current === undefined)
    session.current = tabForPage(session, await session.context.newPage());

  return session.current;
};

const navigateTo = async (session, url) => {
  const tab = await ensureTab(session);

  tab.needsFullSnapshot = true;

  return act(session, async (page) => {
    await page.goto(url, { waitUntil: "domcontentloaded" });
    await page.waitForLoadState("load", { timeout: 5_000 }).catch(() => undefined);
  });
};

const openPreview = async (session, params) => {
  const url = requireText(params, "url");

  if (params.route !== undefined) {
    if (session.proxy === undefined) {
      throw new BrowserOpError(
        "PROXY_UNAVAILABLE",
        "The public-origin preview proxy is not running in this sandbox",
      );
    }
    if (!requireText(params.route, "host").endsWith(`.${session.proxyRoot}`)) {
      invalid(`route.host must end with .${session.proxyRoot}`);
    }

    session.proxy.route(params.route.host, {
      port: requireNumber(params.route, "port"),
      protocol: params.route.protocol,
    });
  }

  return navigateTo(session, url);
};

const compilePattern = (query) => {
  try {
    return new RegExp(query);
  } catch (error) {
    return invalid(`query is not a valid regular expression: ${error.message}`);
  }
};

const find = async (session, params) => {
  const query = requireText(params, "query");
  const matcher = params.match === "regex" ? compilePattern(query) : undefined;
  const needle = query.toLowerCase();
  const snapshot = await captureSnapshot(session.current, { full: true });
  const matches = snapshot.text
    .split("\n")
    .filter((line) =>
      matcher === undefined ? line.toLowerCase().includes(needle) : matcher.test(line),
    )
    .map((line) => ({ line: line.trim(), ref: line.match(/\[ref=(e\d+)\]/)?.[1] ?? null }));

  return {
    matches: matches.slice(0, FIND_MATCH_LIMIT),
    count: matches.length,
    truncated: matches.length > FIND_MATCH_LIMIT,
  };
};

const fillField = async (page, field) => {
  const locator = await target(page, field);

  if (field.type === "checkbox" || field.type === "radio")
    return locator.setChecked(field.value === "true");
  if (field.type === "combobox") return locator.selectOption({ label: field.value });

  return locator.fill(String(field.value));
};

const waitFor = (page, params) => {
  const seconds = Number.isFinite(params.seconds) ? params.seconds : undefined;

  if (params.until === "time") {
    return new Promise((resolve) => setTimeout(resolve, Math.min(seconds ?? 1, 30) * 1_000));
  }
  if (params.until !== "textVisible" && params.until !== "textGone")
    invalid("until must be textVisible, textGone or time");

  return page
    .getByText(requireText(params, "text"))
    .first()
    .waitFor({
      state: params.until === "textVisible" ? "visible" : "hidden",
      timeout: (seconds ?? 30) * 1_000,
    });
};

const selectTab = (session, index) => {
  const tab = session.tabs[index ?? session.tabs.indexOf(session.current)];

  if (tab === undefined) throw new BrowserOpError("TAB_NOT_FOUND", `No tab at index ${index}`);

  return tab;
};

const resetContext = async (session) => {
  await session.context.close();
  await openContext(session);

  return { closed: true, tabs: 0 };
};

const closeTab = async (session, tab) => {
  await tab.page.close();
  if (session.tabs.length === 0) return resetContext(session);

  session.current.needsFullSnapshot = true;

  return { closed: true, tabs: session.tabs.length, ...(await actionResult(session)) };
};

const tabs = async (session, params) => {
  if (params.action === "list") return { tabs: await listTabs(session) };
  if (params.action === "new") {
    session.current = tabForPage(session, await session.context.newPage());
    return params.url === undefined
      ? actionResult(session, { full: true })
      : navigateTo(session, params.url);
  }
  if (params.action === "select") {
    session.current = selectTab(session, requireNumber(params, "index"));
    return actionResult(session, { full: true });
  }
  if (params.action === "close") return closeTab(session, selectTab(session, params.index));

  return invalid("action must be list, new, select or close");
};

const handleDialog = (session, params) => {
  const tab = session.current;
  const open = tab.dialog;

  if (open === undefined)
    throw new BrowserOpError("NO_DIALOG", "No dialog is open on the current tab");

  tab.dialog = undefined;

  return act(session, () =>
    params.accept === true ? open.dialog.accept(params.promptText) : open.dialog.dismiss(),
  );
};

const evaluate = (session, params) =>
  act(session, async (page) => {
    const source = requireText(params, "function");
    const receiver = params.ref === undefined ? page : await target(page, params);

    return serializeValue(await receiver._evaluateFunction(source));
  });

const ping = (session) => ({
  ok: true,
  browserVersion: session.browser.version(),
  tabs: session.tabs.length,
  startedAt: session.startedAt,
  idleMs: session.idleMs,
});

const HANDLERS = {
  ping,
  navigate: (session, params) => navigateTo(session, requireText(params, "url")),
  openPreview,
  back: (session) => act(session, (page) => page.goBack()),
  snapshot: (session, params) =>
    actionResult(session, { full: true, scope: { ref: params.ref, depth: params.depth } }),
  find,
  click: (session, params) =>
    act(session, async (page) =>
      (await target(page, params)).click({
        button: params.button,
        modifiers: params.modifiers,
        clickCount: params.doubleClick === true ? 2 : 1,
      }),
    ),
  type: (session, params) =>
    act(session, async (page) => {
      const locator = await target(page, params);
      const text = typeof params.text === "string" ? params.text : invalid("text must be a string");

      await (params.slowly === true ? locator.pressSequentially(text) : locator.fill(text));
      if (params.submit === true) await locator.press("Enter");
    }),
  fillForm: (session, params) =>
    act(session, async (page) => {
      for (const field of Array.isArray(params.fields)
        ? params.fields
        : invalid("fields must be an array")) {
        await fillField(page, field);
      }
    }),
  pressKey: (session, params) =>
    act(session, (page) => page.keyboard.press(requireText(params, "key"))),
  hover: (session, params) => act(session, async (page) => (await target(page, params)).hover()),
  selectOption: (session, params) =>
    act(session, async (page) => (await target(page, params)).selectOption(params.values)),
  drag: (session, params) =>
    act(session, async (page) => {
      const start = await refLocator(page, {
        ref: requireText(params, "startRef"),
        element: params.startElement,
      });
      const end = await refLocator(page, {
        ref: requireText(params, "endRef"),
        element: params.endElement,
      });

      await start.dragTo(end);
    }),
  waitFor: (session, params) => act(session, (page) => waitFor(page, params)),
  screenshot: screenshotOp,
  console: consoleOp,
  requests: requestsOp,
  request: requestOp,
  resize: (session, params) =>
    act(session, (page) =>
      page.setViewportSize({
        width: requireNumber(params, "width"),
        height: requireNumber(params, "height"),
      }),
    ),
  emulateMedia: (session, params) =>
    act(session, (page) =>
      page.emulateMedia(
        Object.fromEntries(
          ["media", "colorScheme", "reducedMotion", "forcedColors", "contrast"]
            .filter((key) => params[key] !== undefined)
            .map((key) => [key, params[key]]),
        ),
      ),
    ),
  handleDialog,
  evaluate,
  tabs,
  close: (session) =>
    session.current === undefined ? resetContext(session) : closeTab(session, session.current),
  evalScript: (session, params) => act(session, (page) => runScriptSource(session, page, params)),
  runScriptFile: (session, params) => act(session, (page) => runScriptFile(session, page, params)),
};

const DIALOG_EXEMPT = new Set(["handleDialog", "tabs", "console", "requests", "close", "ping"]);
const TAB_EXEMPT = new Set([
  "ping",
  "tabs",
  "close",
  "console",
  "requests",
  "navigate",
  "openPreview",
]);

export const runOp = (session, op, params) => {
  const handler = Object.hasOwn(HANDLERS, op) ? HANDLERS[op] : invalid(`Unknown op ${op}`);
  const dialog = session.current?.dialog;

  if (!DIALOG_EXEMPT.has(op) && dialog !== undefined) {
    throw new BrowserOpError(
      "DIALOG_OPEN",
      `A ${dialog.type} dialog is open ("${dialog.message}"); handle it with BrowserHandleDialog first`,
      { dialog: dialogSummary(dialog) },
    );
  }
  if (!TAB_EXEMPT.has(op) && session.current === undefined) {
    throw new BrowserOpError("NO_TAB", "No browser tab is open; navigate or open a preview first");
  }

  return handler(session, params ?? {});
};

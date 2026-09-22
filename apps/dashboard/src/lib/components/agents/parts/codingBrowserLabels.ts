import type { RetiredCodingToolName } from "./codingActivity";
import type { BrowserToolName } from "./codingBrowserActivity";
import type { CodingLabelContext, CodingLabelSegment } from "./codingLabels";
import { displayInputPath, getPublishedFiles } from "./codingActivity";
import {
  emulatedMediaFeatures,
  inputFlag,
  inputListLength,
  inputNumber,
  inputPage,
  inputSubject,
  outputCount,
  outputPage,
  outputTabCount,
} from "./codingBrowserActivity";
import { ELLIPSIS, pluralize } from "./sentence";

type BrowserLabel = (context: CodingLabelContext) => CodingLabelSegment[];

interface LineOptions {
  fallback?: string;
  quoted?: boolean;
  tail?: string;
}

const text = (value: string): CodingLabelSegment => ({ text: value, kind: "text" });

const subject = (value: string): CodingLabelSegment => ({ text: value, kind: "subject" });

const line = (
  settled: boolean,
  lead: string,
  value: string | undefined,
  { fallback, quoted = false, tail = "" }: LineOptions = {},
) => {
  const end = `${tail}${settled ? "." : ELLIPSIS}`;

  if (!value) return [text(`${[lead, fallback].filter(Boolean).join(" ")}${end}`)];

  if (quoted) return [text(`${lead} “`), subject(value), text(`”${end}`)];

  return [text(`${lead} `), subject(value), text(value.endsWith(ELLIPSIS) ? tail : end)];
};

const sentence = (settled: boolean, running: string, done: string) =>
  line(settled, settled ? done : running, undefined);

const plain =
  (running: string, done: string): BrowserLabel =>
  ({ settled }) =>
    sentence(settled, running, done);

const elementStep =
  (running: string, done: string, fallback: string): BrowserLabel =>
  ({ part, settled }) =>
    line(settled, settled ? done : running, inputSubject(part, "element"), { fallback });

const clickLabel: BrowserLabel = (context) =>
  inputFlag(context.part, "doubleClick")
    ? elementStep("Double-clicking", "Double-clicked", "an element")(context)
    : elementStep("Clicking", "Clicked", "an element")(context);

const navigateLabel: BrowserLabel = ({ part, settled }) =>
  line(settled, settled ? "Opened" : "Opening", inputPage(part) ?? outputPage(part), {
    fallback: "a page",
  });

const openPreviewLabel: BrowserLabel = ({ part, settled }) => {
  const page = outputPage(part);
  const path = inputSubject(part, "path");

  if (settled) return line(settled, "Opened", page, { fallback: "the preview" });
  if (!path || path === "/") return line(settled, "Opening the preview", undefined);

  return line(settled, "Opening the preview at", path);
};

const navigateBackLabel: BrowserLabel = ({ part, settled }) => {
  const page = outputPage(part);

  if (!(settled && page)) return sentence(settled, "Going back", "Went back");

  return line(settled, "Went back to", page);
};

const findLabel: BrowserLabel = ({ part, settled }) => {
  const query = inputSubject(part, "text");
  const count = settled ? outputCount(part) : undefined;

  if (!query) return sentence(settled, "Searching the page", "Searched the page");
  if (!settled) return line(settled, "Finding", query, { quoted: true, tail: " on the page" });
  if (count === undefined) return line(settled, "Searched the page for", query, { quoted: true });
  if (count === 0) return line(settled, "No matches for", query, { quoted: true });

  return line(settled, `Found ${pluralize(count, "match", "matches")} for`, query, {
    quoted: true,
  });
};

const fillFormLabel: BrowserLabel = ({ part, settled }) => {
  const count = inputListLength(part, "fields");
  const lead = settled ? "Filled in" : "Filling in";

  return line(
    settled,
    count ? `${lead} ${pluralize(count, "field")}` : `${lead} a form`,
    undefined,
  );
};

const dragLabel: BrowserLabel = ({ part, settled }) => {
  const start = inputSubject(part, "startElement");
  const end = inputSubject(part, "endElement");

  if (!(start && end)) {
    return line(settled, settled ? "Dragged" : "Dragging", undefined, { fallback: "an element" });
  }

  return [
    text(settled ? "Dragged " : "Dragging "),
    subject(start),
    text(" to "),
    subject(end),
    text(settled ? "." : ELLIPSIS),
  ];
};

const waitForLabel: BrowserLabel = ({ part, settled }) => {
  const lead = settled ? "Waited" : "Waiting";
  const target = inputSubject(part, "text");
  const seconds = inputNumber(part, "seconds");
  const until = inputSubject(part, "until");

  if (until === "time" && seconds !== undefined) {
    return line(settled, `${lead} ${pluralize(seconds, "second")}`, undefined);
  }
  if (!target) return line(settled, `${lead} for the page`, undefined);

  return line(settled, `${lead} for`, target, {
    quoted: true,
    tail: until === "textGone" ? " to disappear" : "",
  });
};

const screenshotLabel: BrowserLabel = ({ part, settled }) => {
  const files = settled ? getPublishedFiles(part) : undefined;
  const element = inputSubject(part, "element");
  const fullPage = inputFlag(part, "fullPage") ? "a full-page screenshot" : "a screenshot";

  if (files && files.length > 1) {
    return line(settled, `Took ${files.length} screenshots`, undefined);
  }
  if (element) return line(settled, `${settled ? "Took" : "Taking"} a screenshot of`, element);

  return line(settled, `${settled ? "Took" : "Taking"} ${fullPage}`, undefined);
};

const CONSOLE_NOUNS: Record<string, string> = {
  error: "console error",
  warning: "console warning",
};

const consoleLabel: BrowserLabel = ({ part, settled }) => {
  const count = settled ? outputCount(part) : undefined;
  const noun = CONSOLE_NOUNS[inputSubject(part, "level") ?? ""] ?? "console message";

  if (count === undefined) {
    return sentence(settled, "Reading the console", "Read the console");
  }
  if (count === 0) return line(settled, `No ${noun}s`, undefined);

  return line(settled, `Read ${pluralize(count, noun)}`, undefined);
};

const networkRequestsLabel: BrowserLabel = ({ part, settled }) => {
  const count = settled ? outputCount(part) : undefined;
  const filter = inputSubject(part, "filter");

  if (count === undefined) {
    return sentence(settled, "Listing network requests", "Listed network requests");
  }

  const lead =
    count === 0 ? "No network requests" : `Listed ${pluralize(count, "network request")}`;

  return line(settled, filter ? `${lead} matching` : lead, filter, { quoted: true });
};

const REQUEST_PARTS: Record<string, string> = {
  requestHeaders: "Read the request headers of request",
  requestBody: "Read the request body of request",
  responseHeaders: "Read the response headers of request",
  responseBody: "Read the response body of request",
};

const networkRequestLabel: BrowserLabel = ({ part, settled }) => {
  const index = inputNumber(part, "index");
  const lead = settled
    ? (REQUEST_PARTS[inputSubject(part, "part") ?? ""] ?? "Inspected request")
    : "Inspecting request";

  if (index === undefined) {
    return sentence(settled, "Inspecting a network request", "Inspected a network request");
  }

  return line(settled, lead, `#${index}`);
};

const resizeLabel: BrowserLabel = ({ part, settled }) => {
  const width = inputNumber(part, "width");
  const height = inputNumber(part, "height");
  const size = width === undefined || height === undefined ? undefined : `${width}×${height}`;

  return line(settled, settled ? "Resized the browser to" : "Resizing the browser to", size, {
    fallback: "a new size",
  });
};

const emulateMediaLabel: BrowserLabel = ({ part, settled }) => {
  const features = emulatedMediaFeatures(part);

  if (features.length === 0) {
    return sentence(settled, "Resetting media emulation", "Reset media emulation");
  }

  return line(settled, settled ? "Emulated" : "Emulating", features.join(", "));
};

const dialogLabel: BrowserLabel = ({ part, settled }) =>
  inputFlag(part, "accept")
    ? sentence(settled, "Accepting the dialog", "Accepted the dialog")
    : sentence(settled, "Dismissing the dialog", "Dismissed the dialog");

const evaluateLabel: BrowserLabel = ({ part, settled }) =>
  line(
    settled,
    settled ? "Ran JavaScript on" : "Running JavaScript on",
    inputSubject(part, "element"),
    {
      fallback: "the page",
    },
  );

const tabsLabel: BrowserLabel = ({ part, settled }) => {
  const action = inputSubject(part, "action");
  const index = inputNumber(part, "index");
  const count = settled ? outputTabCount(part) : undefined;

  if (action === "new") return sentence(settled, "Opening a new tab", "Opened a new tab");
  if (action === "close") return sentence(settled, "Closing a tab", "Closed a tab");
  if (action === "select" && index !== undefined) {
    return line(settled, `${settled ? "Switched" : "Switching"} to tab ${index + 1}`, undefined);
  }
  if (count !== undefined) return line(settled, `Found ${pluralize(count, "open tab")}`, undefined);

  return sentence(settled, "Checking the tabs", "Checked the tabs");
};

const closeLabel: BrowserLabel = ({ part, settled }) =>
  settled && outputTabCount(part) === 0
    ? line(settled, "Closed the browser", undefined)
    : sentence(settled, "Closing the tab", "Closed the tab");

const runScriptLabel: BrowserLabel = ({ part, settled }) =>
  line(
    settled,
    settled ? "Ran Playwright script" : "Running Playwright script",
    displayInputPath(part),
  );

export const BROWSER_ACTIVITY_LABELS: Record<BrowserToolName, BrowserLabel> = {
  BrowserNavigate: navigateLabel,
  BrowserOpenPreview: openPreviewLabel,
  BrowserNavigateBack: navigateBackLabel,
  BrowserSnapshot: plain("Reading the page", "Read the page"),
  BrowserFind: findLabel,
  BrowserClick: clickLabel,
  BrowserType: elementStep("Typing into", "Typed into", "a field"),
  BrowserFillForm: fillFormLabel,
  BrowserPressKey: ({ part, settled }) =>
    line(settled, settled ? "Pressed" : "Pressing", inputSubject(part, "key"), {
      fallback: "a key",
    }),
  BrowserHover: elementStep("Hovering over", "Hovered over", "an element"),
  BrowserSelectOption: elementStep("Choosing an option in", "Chose an option in", "a list"),
  BrowserDrag: dragLabel,
  BrowserWaitFor: waitForLabel,
  BrowserScreenshot: screenshotLabel,
  BrowserConsoleMessages: consoleLabel,
  BrowserNetworkRequests: networkRequestsLabel,
  BrowserNetworkRequest: networkRequestLabel,
  BrowserResize: resizeLabel,
  BrowserEmulateMedia: emulateMediaLabel,
  BrowserHandleDialog: dialogLabel,
  BrowserEvaluate: evaluateLabel,
  BrowserTabs: tabsLabel,
  BrowserClose: closeLabel,
  EvalPlaywrightScript: plain("Running a Playwright script", "Ran a Playwright script"),
  RunPlaywrightScript: runScriptLabel,
};

const captureScreenshotLabel: BrowserLabel = ({ part, settled }) => {
  const files = settled ? getPublishedFiles(part) : undefined;

  if (!files) return sentence(false, "Capturing a screenshot", "Captured a screenshot");
  if (files.length === 1) return sentence(true, "Capturing a screenshot", "Captured a screenshot");

  return line(true, `Captured ${files.length} screenshots`, undefined);
};

export const RETIRED_ACTIVITY_LABELS: Record<RetiredCodingToolName, BrowserLabel> = {
  CaptureScreenshot: captureScreenshotLabel,
};

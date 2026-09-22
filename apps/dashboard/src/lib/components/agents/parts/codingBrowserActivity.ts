import type { CountedLabelParts, GroupedCodingPart } from "./chainGroups";
import type { CodingToolName, CodingToolPart, RetiredCodingToolName } from "./codingActivity";
import {
  BROWSER_TOOL_NAMES,
  type BrowserToolName,
} from "@reintersect/background-jobs/ai/codingToolNames";
import { getCodingToolName, isRecord, stringField } from "./codingActivity";
import { ELLIPSIS } from "./sentence";

export { BROWSER_TOOL_NAMES, type BrowserToolName };

type BrowserIconType = "bookOpen" | "camera" | "globe" | "pointer" | "search" | "terminal";

const BROWSER_TOOL_SET = new Set<CodingToolName>(BROWSER_TOOL_NAMES);

const SUBJECT_MAX_LENGTH = 48;

export const isBrowserToolName = (name: CodingToolName): name is BrowserToolName =>
  BROWSER_TOOL_SET.has(name);

export const isGroupableBrowserStep = (part: CodingToolPart) => {
  const name = getCodingToolName(part);

  return (
    isBrowserToolName(name) &&
    name !== "BrowserScreenshot" &&
    part.state === "output-available" &&
    !part.preliminary
  );
};

export const truncateSubject = (value: string) => {
  const collapsed = value.trim().replace(/\s+/gu, " ");

  if (collapsed.length <= SUBJECT_MAX_LENGTH) return collapsed;

  return `${collapsed.slice(0, SUBJECT_MAX_LENGTH - 1).trimEnd()}${ELLIPSIS}`;
};

export const displayUrl = (url: string) => {
  if (!URL.canParse(url)) return truncateSubject(url);

  const parsed = new URL(url);

  if (parsed.host === "") return truncateSubject(url);

  const path = parsed.pathname === "/" ? "" : parsed.pathname;

  return truncateSubject(`${parsed.host}${path}`);
};

const settledOutput = (part: CodingToolPart) =>
  part.state === "output-available" && isRecord(part.output) ? part.output : undefined;

const inputField = (part: CodingToolPart, field: string) =>
  isRecord(part.input) ? part.input[field] : undefined;

export const inputSubject = (part: CodingToolPart, field: string) => {
  const value = stringField(part.input, field);

  return value?.trim() ? truncateSubject(value) : undefined;
};

export const inputNumber = (part: CodingToolPart, field: string) => {
  const value = inputField(part, field);

  return typeof value === "number" ? value : undefined;
};

export const inputFlag = (part: CodingToolPart, field: string) => inputField(part, field) === true;

export const inputListLength = (part: CodingToolPart, field: string) => {
  const value = inputField(part, field);

  return Array.isArray(value) ? value.length : undefined;
};

export const outputPage = (part: CodingToolPart) => {
  const url = stringField(settledOutput(part), "url");

  return url?.trim() ? displayUrl(url) : undefined;
};

export const inputPage = (part: CodingToolPart) => {
  const url = stringField(part.input, "url");

  return url?.trim() ? displayUrl(url) : undefined;
};

export const outputCount = (part: CodingToolPart) => {
  const count = settledOutput(part)?.count;

  return typeof count === "number" ? count : undefined;
};

export const outputTabCount = (part: CodingToolPart) => {
  const tabs = settledOutput(part)?.tabs;

  if (Array.isArray(tabs)) return tabs.length;

  return typeof tabs === "number" ? tabs : undefined;
};

export const emulatedMediaFeatures = (part: CodingToolPart) =>
  [
    stringField(part.input, "colorScheme")?.concat(" color scheme"),
    stringField(part.input, "reducedMotion") === "reduce" ? "reduced motion" : undefined,
    stringField(part.input, "forcedColors") === "active" ? "forced colors" : undefined,
    stringField(part.input, "contrast") === "more" ? "more contrast" : undefined,
    stringField(part.input, "media")?.concat(" media"),
  ].filter((feature) => feature !== undefined);

export const BROWSER_TOOL_ACTIONS: Record<BrowserToolName, string> = {
  BrowserNavigate: "open the page",
  BrowserOpenPreview: "open the preview",
  BrowserNavigateBack: "go back",
  BrowserSnapshot: "read the page",
  BrowserFind: "search the page",
  BrowserClick: "click the element",
  BrowserType: "type into the field",
  BrowserFillForm: "fill in the form",
  BrowserPressKey: "press the key",
  BrowserHover: "hover over the element",
  BrowserSelectOption: "choose the option",
  BrowserDrag: "drag the element",
  BrowserWaitFor: "wait for the page",
  BrowserScreenshot: "take a screenshot",
  BrowserConsoleMessages: "read the console",
  BrowserNetworkRequests: "list network requests",
  BrowserNetworkRequest: "inspect the request",
  BrowserResize: "resize the browser",
  BrowserEmulateMedia: "change the media settings",
  BrowserHandleDialog: "answer the dialog",
  BrowserEvaluate: "run JavaScript on the page",
  BrowserTabs: "manage the tabs",
  BrowserClose: "close the tab",
  EvalPlaywrightScript: "run a Playwright script",
  RunPlaywrightScript: "run the Playwright script",
};

export const RETIRED_TOOL_ACTIONS: Record<RetiredCodingToolName, string> = {
  CaptureScreenshot: "capture a screenshot",
};

const SUBJECT_ACTIONS: Partial<Record<BrowserToolName, (subject: string) => string>> = {
  BrowserClick: (element) => `click “${element}”`,
  BrowserType: (element) => `type into “${element}”`,
  BrowserHover: (element) => `hover over “${element}”`,
  BrowserSelectOption: (element) => `choose an option in “${element}”`,
};

export const browserToolAction = (part: CodingToolPart) => {
  const name = getCodingToolName(part);

  if (!isBrowserToolName(name)) return;
  if (name === "BrowserNavigate") {
    const page = inputPage(part);

    return page ? `open ${page}` : undefined;
  }
  if (name === "BrowserPressKey") {
    const key = inputSubject(part, "key");

    return key ? `press ${key}` : undefined;
  }

  const element = inputSubject(part, "element");
  const describe = SUBJECT_ACTIONS[name];

  return element && describe ? describe(element) : undefined;
};

export const BROWSER_FAILURE_REASONS: Record<string, string> = {
  BROWSER_FAILED: "The browser could not complete the step.",
  BROWSER_UNAVAILABLE: "The browser isn't available in this sandbox yet. Try again.",
  SCRIPT_FAILED: "The Playwright script threw.",
  PREVIEW_NOT_FOUND: "That preview wasn't found.",
};

export const BROWSER_ICONS: Record<BrowserToolName, BrowserIconType> = {
  BrowserNavigate: "globe",
  BrowserOpenPreview: "globe",
  BrowserNavigateBack: "globe",
  BrowserSnapshot: "bookOpen",
  BrowserFind: "search",
  BrowserClick: "pointer",
  BrowserType: "pointer",
  BrowserFillForm: "pointer",
  BrowserPressKey: "pointer",
  BrowserHover: "pointer",
  BrowserSelectOption: "pointer",
  BrowserDrag: "pointer",
  BrowserWaitFor: "globe",
  BrowserScreenshot: "camera",
  BrowserConsoleMessages: "terminal",
  BrowserNetworkRequests: "globe",
  BrowserNetworkRequest: "globe",
  BrowserResize: "globe",
  BrowserEmulateMedia: "globe",
  BrowserHandleDialog: "pointer",
  BrowserEvaluate: "terminal",
  BrowserTabs: "globe",
  BrowserClose: "globe",
  EvalPlaywrightScript: "terminal",
  RunPlaywrightScript: "terminal",
};

export const browserGroupLabelParts = (
  parts: ReadonlyArray<GroupedCodingPart>,
): CountedLabelParts => ({
  before: "Used the browser ·",
  count: parts.length,
  after: parts.length === 1 ? "step" : "steps",
});

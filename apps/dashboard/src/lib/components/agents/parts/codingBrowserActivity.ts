import type { CountedLabelParts, GroupedCodingPart } from "./chainGroups";
import type { CodingToolName, CodingToolPart, RetiredCodingToolName } from "./codingActivity";
import {
  BROWSER_TOOL_NAMES,
  type BrowserToolName,
} from "@reintersect/background-jobs/ai/codingToolNames";
import { m } from "@reintersect/copy/messages";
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

export const emulatedMediaFeatures = (part: CodingToolPart) => {
  const colorScheme = stringField(part.input, "colorScheme");
  const media = stringField(part.input, "media");

  return [
    colorScheme === undefined
      ? undefined
      : m.agents_activity_browser_media_color_scheme({ scheme: colorScheme }),
    stringField(part.input, "reducedMotion") === "reduce"
      ? m.agents_activity_browser_media_reduced_motion()
      : undefined,
    stringField(part.input, "forcedColors") === "active"
      ? m.agents_activity_browser_media_forced_colors()
      : undefined,
    stringField(part.input, "contrast") === "more"
      ? m.agents_activity_browser_media_more_contrast()
      : undefined,
    media === undefined ? undefined : m.agents_activity_browser_media_type({ media }),
  ].filter((feature) => feature !== undefined);
};

export const BROWSER_TOOL_ACTIONS: Record<BrowserToolName, string> = {
  BrowserNavigate: m.agents_activity_browser_action_navigate(),
  BrowserOpenPreview: m.agents_activity_browser_action_open_preview(),
  BrowserNavigateBack: m.agents_activity_browser_action_navigate_back(),
  BrowserSnapshot: m.agents_activity_browser_action_snapshot(),
  BrowserFind: m.agents_activity_browser_action_find(),
  BrowserClick: m.agents_activity_browser_action_click(),
  BrowserType: m.agents_activity_browser_action_type(),
  BrowserFillForm: m.agents_activity_browser_action_fill_form(),
  BrowserPressKey: m.agents_activity_browser_action_press_key(),
  BrowserHover: m.agents_activity_browser_action_hover(),
  BrowserSelectOption: m.agents_activity_browser_action_select_option(),
  BrowserDrag: m.agents_activity_browser_action_drag(),
  BrowserWaitFor: m.agents_activity_browser_action_wait_for(),
  BrowserScreenshot: m.agents_activity_browser_action_screenshot(),
  BrowserConsoleMessages: m.agents_activity_browser_action_console_messages(),
  BrowserNetworkRequests: m.agents_activity_browser_action_network_requests(),
  BrowserNetworkRequest: m.agents_activity_browser_action_network_request(),
  BrowserResize: m.agents_activity_browser_action_resize(),
  BrowserEmulateMedia: m.agents_activity_browser_action_emulate_media(),
  BrowserHandleDialog: m.agents_activity_browser_action_handle_dialog(),
  BrowserEvaluate: m.agents_activity_browser_action_evaluate(),
  BrowserTabs: m.agents_activity_browser_action_tabs(),
  BrowserClose: m.agents_activity_browser_action_close(),
  EvalPlaywrightScript: m.agents_activity_browser_action_eval_playwright_script(),
  RunPlaywrightScript: m.agents_activity_browser_action_run_playwright_script(),
};

export const RETIRED_TOOL_ACTIONS: Record<RetiredCodingToolName, string> = {
  CaptureScreenshot: m.agents_activity_browser_action_capture_screenshot(),
};

const SUBJECT_ACTIONS: Partial<Record<BrowserToolName, (element: string) => string>> = {
  BrowserClick: (element) => m.agents_activity_browser_action_click_subject({ element }),
  BrowserType: (element) => m.agents_activity_browser_action_type_subject({ element }),
  BrowserHover: (element) => m.agents_activity_browser_action_hover_subject({ element }),
  BrowserSelectOption: (element) =>
    m.agents_activity_browser_action_select_option_subject({ element }),
};

export const browserToolAction = (part: CodingToolPart) => {
  const name = getCodingToolName(part);

  if (!isBrowserToolName(name)) return;
  if (name === "BrowserNavigate") {
    const page = inputPage(part);

    return page ? m.agents_activity_browser_action_navigate_subject({ page }) : undefined;
  }
  if (name === "BrowserPressKey") {
    const key = inputSubject(part, "key");

    return key ? m.agents_activity_browser_action_press_key_subject({ key }) : undefined;
  }

  const element = inputSubject(part, "element");
  const describe = SUBJECT_ACTIONS[name];

  return element && describe ? describe(element) : undefined;
};

export const BROWSER_FAILURE_REASONS: Record<string, string> = {
  BROWSER_FAILED: m.agents_activity_browser_failure_browser_failed(),
  BROWSER_UNAVAILABLE: m.agents_activity_browser_failure_browser_unavailable(),
  SCRIPT_FAILED: m.agents_activity_browser_failure_script_failed(),
  PREVIEW_NOT_FOUND: m.agents_activity_browser_failure_preview_not_found(),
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
  before: m.agents_activity_browser_group_before(),
  count: parts.length,
  after: m.agents_activity_browser_group_steps_unit({ count: parts.length }),
});

import type { RetiredCodingToolName } from "./codingActivity";
import type { BrowserToolName } from "./codingBrowserActivity";
import type { CodingLabelContext, CodingLabelSegment } from "./codingLabels";
import { m } from "@reintersect/copy/messages";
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
import { ELLIPSIS } from "./sentence";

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
    ? elementStep(
        m.agents_activity_browser_double_clicking(),
        m.agents_activity_browser_double_clicked(),
        m.agents_activity_browser_an_element(),
      )(context)
    : elementStep(
        m.agents_activity_browser_clicking(),
        m.agents_activity_browser_clicked(),
        m.agents_activity_browser_an_element(),
      )(context);

const navigateLabel: BrowserLabel = ({ part, settled }) =>
  line(
    settled,
    settled ? m.agents_activity_browser_opened() : m.agents_activity_browser_opening(),
    inputPage(part) ?? outputPage(part),
    { fallback: m.agents_activity_browser_a_page() },
  );

const openPreviewLabel: BrowserLabel = ({ part, settled }) => {
  const page = outputPage(part);
  const path = inputSubject(part, "path");

  if (settled) {
    return line(settled, m.agents_activity_browser_opened(), page, {
      fallback: m.agents_activity_browser_the_preview(),
    });
  }
  if (!path || path === "/") {
    return line(settled, m.agents_activity_browser_opening_preview(), undefined);
  }

  return line(settled, m.agents_activity_browser_opening_preview_at(), path);
};

const navigateBackLabel: BrowserLabel = ({ part, settled }) => {
  const page = outputPage(part);

  if (!(settled && page)) {
    return sentence(
      settled,
      m.agents_activity_browser_going_back(),
      m.agents_activity_browser_went_back(),
    );
  }

  return line(settled, m.agents_activity_browser_went_back_to(), page);
};

const findLabel: BrowserLabel = ({ part, settled }) => {
  const query = inputSubject(part, "text");
  const count = settled ? outputCount(part) : undefined;

  if (!query) {
    return sentence(
      settled,
      m.agents_activity_browser_searching_page(),
      m.agents_activity_browser_searched_page(),
    );
  }
  if (!settled) {
    return line(settled, m.agents_activity_browser_finding(), query, {
      quoted: true,
      tail: m.agents_activity_browser_on_the_page_tail(),
    });
  }
  if (count === undefined) {
    return line(settled, m.agents_activity_browser_searched_page_for(), query, { quoted: true });
  }
  if (count === 0) {
    return line(settled, m.agents_activity_browser_no_matches_for(), query, { quoted: true });
  }

  return line(settled, m.agents_activity_browser_found_matches_for({ count }), query, {
    quoted: true,
  });
};

const fillFormLabel: BrowserLabel = ({ part, settled }) => {
  const count = inputListLength(part, "fields");

  if (count) {
    return line(
      settled,
      settled
        ? m.agents_activity_browser_filled_in_fields({ count })
        : m.agents_activity_browser_filling_in_fields({ count }),
      undefined,
    );
  }

  return line(
    settled,
    settled
      ? m.agents_activity_browser_filled_in_form()
      : m.agents_activity_browser_filling_in_form(),
    undefined,
  );
};

const dragLabel: BrowserLabel = ({ part, settled }) => {
  const start = inputSubject(part, "startElement");
  const end = inputSubject(part, "endElement");
  const lead = settled ? m.agents_activity_browser_dragged() : m.agents_activity_browser_dragging();

  if (!(start && end)) {
    return line(settled, lead, undefined, { fallback: m.agents_activity_browser_an_element() });
  }

  return [
    text(`${lead} `),
    subject(start),
    text(m.agents_activity_browser_drag_to()),
    subject(end),
    text(settled ? "." : ELLIPSIS),
  ];
};

const waitForLabel: BrowserLabel = ({ part, settled }) => {
  const target = inputSubject(part, "text");
  const seconds = inputNumber(part, "seconds");
  const until = inputSubject(part, "until");

  if (until === "time" && seconds !== undefined) {
    return line(
      settled,
      settled
        ? m.agents_activity_browser_waited_seconds({ count: seconds })
        : m.agents_activity_browser_waiting_seconds({ count: seconds }),
      undefined,
    );
  }
  if (!target) {
    return line(
      settled,
      settled
        ? m.agents_activity_browser_waited_for_page()
        : m.agents_activity_browser_waiting_for_page(),
      undefined,
    );
  }

  return line(
    settled,
    settled ? m.agents_activity_browser_waited_for() : m.agents_activity_browser_waiting_for(),
    target,
    {
      quoted: true,
      tail: until === "textGone" ? m.agents_activity_browser_to_disappear_tail() : "",
    },
  );
};

const screenshotLead = (settled: boolean, fullPage: boolean) => {
  if (fullPage) {
    return settled
      ? m.agents_activity_browser_took_full_page_screenshot()
      : m.agents_activity_browser_taking_full_page_screenshot();
  }

  return settled
    ? m.agents_activity_browser_took_screenshot()
    : m.agents_activity_browser_taking_screenshot();
};

const screenshotLabel: BrowserLabel = ({ part, settled }) => {
  const files = settled ? getPublishedFiles(part) : undefined;
  const element = inputSubject(part, "element");

  if (files && files.length > 1) {
    return line(
      settled,
      m.agents_activity_browser_took_screenshots({ count: files.length }),
      undefined,
    );
  }
  if (element) {
    return line(
      settled,
      settled
        ? m.agents_activity_browser_took_screenshot_of()
        : m.agents_activity_browser_taking_screenshot_of(),
      element,
    );
  }

  return line(settled, screenshotLead(settled, inputFlag(part, "fullPage")), undefined);
};

interface ConsoleCopy {
  none: () => string;
  read: (inputs: { count: number }) => string;
}

const CONSOLE_COPY: Record<string, ConsoleCopy> = {
  error: {
    none: m.agents_activity_browser_no_console_errors,
    read: m.agents_activity_browser_read_console_errors,
  },
  warning: {
    none: m.agents_activity_browser_no_console_warnings,
    read: m.agents_activity_browser_read_console_warnings,
  },
};

const CONSOLE_MESSAGE_COPY: ConsoleCopy = {
  none: m.agents_activity_browser_no_console_messages,
  read: m.agents_activity_browser_read_console_messages,
};

const consoleLabel: BrowserLabel = ({ part, settled }) => {
  const count = settled ? outputCount(part) : undefined;
  const copy = CONSOLE_COPY[inputSubject(part, "level") ?? ""] ?? CONSOLE_MESSAGE_COPY;

  if (count === undefined) {
    return sentence(
      settled,
      m.agents_activity_browser_reading_console(),
      m.agents_activity_browser_read_console(),
    );
  }
  if (count === 0) return line(settled, copy.none(), undefined);

  return line(settled, copy.read({ count }), undefined);
};

const networkRequestsLabel: BrowserLabel = ({ part, settled }) => {
  const count = settled ? outputCount(part) : undefined;
  const filter = inputSubject(part, "filter");

  if (count === undefined) {
    return sentence(
      settled,
      m.agents_activity_browser_listing_network_requests(),
      m.agents_activity_browser_listed_network_requests(),
    );
  }

  const lead =
    count === 0
      ? m.agents_activity_browser_no_network_requests()
      : m.agents_activity_browser_listed_network_requests_count({ count });

  return line(
    settled,
    filter ? m.agents_activity_browser_network_requests_matching({ lead }) : lead,
    filter,
    { quoted: true },
  );
};

const REQUEST_PARTS: Record<string, string> = {
  requestHeaders: m.agents_activity_browser_read_request_headers(),
  requestBody: m.agents_activity_browser_read_request_body(),
  responseHeaders: m.agents_activity_browser_read_response_headers(),
  responseBody: m.agents_activity_browser_read_response_body(),
};

const networkRequestLabel: BrowserLabel = ({ part, settled }) => {
  const index = inputNumber(part, "index");
  const lead = settled
    ? (REQUEST_PARTS[inputSubject(part, "part") ?? ""] ??
      m.agents_activity_browser_inspected_request())
    : m.agents_activity_browser_inspecting_request();

  if (index === undefined) {
    return sentence(
      settled,
      m.agents_activity_browser_inspecting_network_request(),
      m.agents_activity_browser_inspected_network_request(),
    );
  }

  return line(settled, lead, `#${index}`);
};

const resizeLabel: BrowserLabel = ({ part, settled }) => {
  const width = inputNumber(part, "width");
  const height = inputNumber(part, "height");
  const size = width === undefined || height === undefined ? undefined : `${width}×${height}`;

  return line(
    settled,
    settled ? m.agents_activity_browser_resized_to() : m.agents_activity_browser_resizing_to(),
    size,
    { fallback: m.agents_activity_browser_a_new_size() },
  );
};

const emulateMediaLabel: BrowserLabel = ({ part, settled }) => {
  const features = emulatedMediaFeatures(part);

  if (features.length === 0) {
    return sentence(
      settled,
      m.agents_activity_browser_resetting_media_emulation(),
      m.agents_activity_browser_reset_media_emulation(),
    );
  }

  return line(
    settled,
    settled ? m.agents_activity_browser_emulated() : m.agents_activity_browser_emulating(),
    features.join(", "),
  );
};

const dialogLabel: BrowserLabel = ({ part, settled }) =>
  inputFlag(part, "accept")
    ? sentence(
        settled,
        m.agents_activity_browser_accepting_dialog(),
        m.agents_activity_browser_accepted_dialog(),
      )
    : sentence(
        settled,
        m.agents_activity_browser_dismissing_dialog(),
        m.agents_activity_browser_dismissed_dialog(),
      );

const evaluateLabel: BrowserLabel = ({ part, settled }) =>
  line(
    settled,
    settled
      ? m.agents_activity_browser_ran_javascript_on()
      : m.agents_activity_browser_running_javascript_on(),
    inputSubject(part, "element"),
    {
      fallback: m.agents_activity_browser_the_page(),
    },
  );

const tabsLabel: BrowserLabel = ({ part, settled }) => {
  const action = inputSubject(part, "action");
  const index = inputNumber(part, "index");
  const count = settled ? outputTabCount(part) : undefined;

  if (action === "new") {
    return sentence(
      settled,
      m.agents_activity_browser_opening_new_tab(),
      m.agents_activity_browser_opened_new_tab(),
    );
  }
  if (action === "close") {
    return sentence(
      settled,
      m.agents_activity_browser_closing_a_tab(),
      m.agents_activity_browser_closed_a_tab(),
    );
  }
  if (action === "select" && index !== undefined) {
    return line(
      settled,
      settled
        ? m.agents_activity_browser_switched_to_tab({ tab: index + 1 })
        : m.agents_activity_browser_switching_to_tab({ tab: index + 1 }),
      undefined,
    );
  }
  if (count !== undefined) {
    return line(settled, m.agents_activity_browser_found_open_tabs({ count }), undefined);
  }

  return sentence(
    settled,
    m.agents_activity_browser_checking_tabs(),
    m.agents_activity_browser_checked_tabs(),
  );
};

const closeLabel: BrowserLabel = ({ part, settled }) =>
  settled && outputTabCount(part) === 0
    ? line(settled, m.agents_activity_browser_closed_browser(), undefined)
    : sentence(
        settled,
        m.agents_activity_browser_closing_the_tab(),
        m.agents_activity_browser_closed_the_tab(),
      );

const runScriptLabel: BrowserLabel = ({ part, settled }) =>
  line(
    settled,
    settled
      ? m.agents_activity_browser_ran_playwright_script()
      : m.agents_activity_browser_running_playwright_script(),
    displayInputPath(part),
  );

export const BROWSER_ACTIVITY_LABELS: Record<BrowserToolName, BrowserLabel> = {
  BrowserNavigate: navigateLabel,
  BrowserOpenPreview: openPreviewLabel,
  BrowserNavigateBack: navigateBackLabel,
  BrowserSnapshot: plain(
    m.agents_activity_browser_reading_page(),
    m.agents_activity_browser_read_page(),
  ),
  BrowserFind: findLabel,
  BrowserClick: clickLabel,
  BrowserType: elementStep(
    m.agents_activity_browser_typing_into(),
    m.agents_activity_browser_typed_into(),
    m.agents_activity_browser_a_field(),
  ),
  BrowserFillForm: fillFormLabel,
  BrowserPressKey: ({ part, settled }) =>
    line(
      settled,
      settled ? m.agents_activity_browser_pressed() : m.agents_activity_browser_pressing(),
      inputSubject(part, "key"),
      { fallback: m.agents_activity_browser_a_key() },
    ),
  BrowserHover: elementStep(
    m.agents_activity_browser_hovering_over(),
    m.agents_activity_browser_hovered_over(),
    m.agents_activity_browser_an_element(),
  ),
  BrowserSelectOption: elementStep(
    m.agents_activity_browser_choosing_option_in(),
    m.agents_activity_browser_chose_option_in(),
    m.agents_activity_browser_a_list(),
  ),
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
  EvalPlaywrightScript: plain(
    m.agents_activity_browser_running_a_playwright_script(),
    m.agents_activity_browser_ran_a_playwright_script(),
  ),
  RunPlaywrightScript: runScriptLabel,
};

const captureScreenshotLabel: BrowserLabel = ({ part, settled }) => {
  const files = settled ? getPublishedFiles(part) : undefined;
  const running = m.agents_activity_browser_capturing_screenshot();
  const done = m.agents_activity_browser_captured_screenshot();

  if (!files) return sentence(false, running, done);
  if (files.length === 1) return sentence(true, running, done);

  return line(
    true,
    m.agents_activity_browser_captured_screenshots({ count: files.length }),
    undefined,
  );
};

export const RETIRED_ACTIVITY_LABELS: Record<RetiredCodingToolName, BrowserLabel> = {
  CaptureScreenshot: captureScreenshotLabel,
};

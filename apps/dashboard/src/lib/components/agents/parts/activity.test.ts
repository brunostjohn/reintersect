import type { ReasoningShape } from "@reintersect/database/agentFixtures";
import type { ToolProvider } from "$lib/components/agents/parts/activity";
import { REASONING_TEXT, TOOL_PART_STATES } from "@reintersect/database/agentFixtures";
import { describe, expect, it } from "vitest";
import {
  getConnectionActivity,
  getMultiChoiceActivity,
  getMultiExecuteActivity,
  getMultiExecuteRows,
  getMultiExecuteToolSlugs,
  getReasoningActivity,
  getSearchToolsActivity,
  getTodoActivity,
  getToolUsage,
  getUpdateTodoStatusActivity,
  getWebSearchActivity,
  getWorkbenchActivity,
} from "$lib/components/agents/parts/activity";
import {
  getFindInAssetActivity,
  getRenderAssetPageActivity,
  getViewAssetActivity,
} from "$lib/components/agents/parts/assetActivity";
import {
  getListEmojisActivity,
  getLookupEmojiActivity,
} from "$lib/components/agents/parts/emojiActivity";
import {
  getFindInLinkActivity,
  getViewLinkActivity,
} from "$lib/components/agents/parts/linkActivity";

const workbenchPart = (state: string, thought: string | undefined = "Inspect the data") =>
  ({
    type: "tool-ConnectorWorkbench",
    state,
    toolCallId: "workbench-1",
    input: thought === undefined ? {} : { thought },
  }) as unknown as Parameters<typeof getWorkbenchActivity>[0];

const searchPart = (state: string, queries?: { use_case: string }[]) =>
  ({
    type: "tool-SearchConnectorTools",
    state,
    toolCallId: "search-1",
    input: queries ? { queries } : undefined,
  }) as unknown as Parameters<typeof getSearchToolsActivity>[0];

const multiExecutePart = (state: string, tools: { tool_slug: string }[]) =>
  ({
    type: "tool-ExecuteConnectorTools",
    state,
    toolCallId: "multi-1",
    input: { tools },
  }) as unknown as Parameters<typeof getMultiExecuteToolSlugs>[0];

const viewAssetPart = (
  state: string,
  fileName = "deck.pdf",
  view: Record<string, unknown> = { delivery: "native" },
) =>
  ({
    type: "tool-ViewAsset",
    state,
    toolCallId: "view-1",
    input: { assetId: "tz9wq3k1m7x5c0bd82jvhr4n" },
    output:
      state === "output-available"
        ? {
            assetId: "tz9wq3k1m7x5c0bd82jvhr4n",
            fileName,
            mediaCategory: "pdf",
            fileSize: 2048,
            url: "https://app.reintersect.com/files/tz9wq3k1m7x5c0bd82jvhr4n",
            ...view,
          }
        : undefined,
  }) as unknown as Parameters<typeof getViewAssetActivity>[0];

const findInAssetPart = (state: string, resultCount = 2) =>
  ({
    type: "tool-FindInAsset",
    state,
    toolCallId: "find-1",
    input: { assetId: "tz9wq3k1m7x5c0bd82jvhr4n", query: "revenue" },
    output:
      state === "output-available"
        ? {
            fileName: "report.pdf",
            results: Array.from({ length: resultCount }, (_, index) => ({
              kind: "page",
              number: index + 1,
              label: String(index + 1),
              excerpt: "Revenue grew",
            })),
          }
        : undefined,
  }) as unknown as Parameters<typeof getFindInAssetActivity>[0];

const PAGE_URL = "https://www.example.com/guides/pricing";

const viewLinkPart = (state: string, view: Record<string, unknown> = { delivery: "text" }) =>
  ({
    type: "tool-ViewLink",
    state,
    toolCallId: "view-link-1",
    input: { url: PAGE_URL },
    output: state === "output-available" ? { url: PAGE_URL, ...view } : undefined,
  }) as unknown as Parameters<typeof getViewLinkActivity>[0];

const findInLinkPart = (state: string, title?: string) =>
  ({
    type: "tool-FindInLink",
    state,
    toolCallId: "find-link-1",
    input: { url: PAGE_URL, query: "annual billing" },
    output:
      state === "output-available"
        ? { url: PAGE_URL, ...(title && { title }), matches: [] }
        : undefined,
  }) as unknown as Parameters<typeof getFindInLinkActivity>[0];

const renderAssetPagePart = (state: string) =>
  ({
    type: "tool-RenderAssetPage",
    state,
    toolCallId: "render-1",
    input: { assetId: "tz9wq3k1m7x5c0bd82jvhr4n", page: 4 },
    output:
      state === "output-available"
        ? { fileName: "report.pdf", page: 4, pageCount: 12, delivery: "native" }
        : undefined,
  }) as unknown as Parameters<typeof getRenderAssetPageActivity>[0];

const lookedUpEmoji = (name: string) => ({
  reference: `:${name}:`,
  id: `emoji-${name}`,
  name,
  description: "We shipped it.",
  describedBy: "team",
  animated: true,
  source: { kind: "workspace" },
  removed: false,
  delivery: "native",
});

const lookupEmojiPart = (
  state: string,
  errorText?: string,
  emojis: ReadonlyArray<string> = [":partyparrot:"],
) =>
  ({
    type: "tool-LookupEmoji",
    state,
    toolCallId: "emoji-1",
    input: { emojis },
    errorText,
    output:
      state === "output-available"
        ? {
            results: emojis.map((emoji) => lookedUpEmoji(emoji.replace(/:/g, ""))),
            notFound: [],
          }
        : undefined,
  }) as unknown as Parameters<typeof getLookupEmojiActivity>[0];

const listEmojisPart = (state: string) =>
  ({
    type: "tool-ListEmojis",
    state,
    toolCallId: "emoji-list-1",
    input: {},
    output: state === "output-available" ? { emoji: [], unknown: [], truncated: false } : undefined,
  }) as unknown as Parameters<typeof getListEmojisActivity>[0];

const multiChoicePart = (state: string, questions = [{ question: "Which inbox?" }]) =>
  ({
    type: "tool-multiChoice",
    state,
    toolCallId: "choice-1",
    input: { questions },
  }) as unknown as Parameters<typeof getMultiChoiceActivity>[0];

const CONNECTION_OUTCOMES = ["connected", "alreadyConnected", "cancelled", "failed"] as const;

const connectionPart = (
  state: string,
  outcome: (typeof CONNECTION_OUTCOMES)[number] = "connected",
  reason = "The user closed the popup.",
  toolkitSlug = "gmail",
) =>
  ({
    type: "tool-createConnection",
    state,
    toolCallId: "connect-1",
    input: { toolkitSlug },
    output: state === "output-available" ? { outcome, reason } : undefined,
  }) as unknown as Parameters<typeof getConnectionActivity>[0];

const reasoningPart = (shape: ReasoningShape, state: "streaming" | "done") =>
  ({ type: "reasoning", state, text: REASONING_TEXT[shape] }) as unknown as Parameters<
    typeof getReasoningActivity
  >[0];

const todoPart = (state: string, todos?: { status: string; title: string }[]) =>
  ({
    type: "tool-SetTodos",
    state,
    toolCallId: "todos-1",
    input: todos ? { todos } : undefined,
  }) as unknown as Parameters<typeof getTodoActivity>[0];

const updateTodoPart = (state: string, status = "pending") =>
  ({
    type: "tool-UpdateTodoStatus",
    state,
    toolCallId: "todo-update-1",
    input: { id: "todo-2", status },
    output:
      state === "output-available"
        ? {
            todos: [
              { id: "todo-1", status: "completed", title: "Read the schema" },
              { id: "todo-2", status, title: "Write the migration" },
            ],
          }
        : undefined,
  }) as unknown as Parameters<typeof getUpdateTodoStatusActivity>[0];

const TODOS = [
  { status: "completed", title: "Read the schema" },
  { status: "pending", title: "Write the migration" },
  { status: "completed", title: "Update the docs" },
];

const GMAIL = { toolkitSlug: "gmail", name: "Gmail" };
const LINEAR = { toolkitSlug: "linear", name: "Linear" };
const COMPOSIO_SEARCH = { toolkitSlug: "composio_search", name: "Composio Search" };
const GMAIL_TOOLKIT = { slug: "gmail", name: "Gmail" };

describe("getWorkbenchActivity", () => {
  it("withholds a half-streamed thought so the label never rewrites itself", () => {
    expect(getWorkbenchActivity(workbenchPart("input-streaming")).label).toBe("Using workbench…");
  });

  it("uses the thought once the input has finished streaming", () => {
    expect(getWorkbenchActivity(workbenchPart("input-available")).label).toBe(
      "Using workbench to inspect the data…",
    );
  });

  it("keeps one icon for the whole life of the step", () => {
    const icons = ["input-streaming", "input-available", "output-available"].map(
      (state) => getWorkbenchActivity(workbenchPart(state)).icon.type,
    );

    expect(new Set(icons)).toEqual(new Set(["workbench"]));
  });

  it("does not stack punctuation on a thought the model already ended", () => {
    expect(getWorkbenchActivity(workbenchPart("input-available", "Inspect the data.")).label).toBe(
      "Using workbench to inspect the data…",
    );
    expect(getWorkbenchActivity(workbenchPart("output-available", "Inspect the data.")).label).toBe(
      "Used workbench to inspect the data.",
    );
  });
});

describe("getSearchToolsActivity", () => {
  it("withholds half-streamed queries", () => {
    expect(
      getSearchToolsActivity(searchPart("input-streaming", [{ use_case: "find issues" }])).label,
    ).toBe("Searching for tools…");
  });

  it("keeps one icon for the whole life of the step", () => {
    const icons = ["input-streaming", "input-available", "output-available"].map(
      (state) => getSearchToolsActivity(searchPart(state, [{ use_case: "find issues" }])).icon.type,
    );

    expect(new Set(icons)).toEqual(new Set(["search"]));
  });

  it("only reaches for terminal punctuation once the step is terminal", () => {
    expect(
      getSearchToolsActivity(searchPart("input-available", [{ use_case: "find issues" }])).label,
    ).toBe("Searching for a tool that can find issues…");
    expect(
      getSearchToolsActivity(searchPart("output-available", [{ use_case: "find issues" }])).label,
    ).toBe("Searched for a tool that can find issues.");
  });

  it("does not double the period when the model ends its own use case", () => {
    expect(
      getSearchToolsActivity(searchPart("output-available", [{ use_case: "find issues." }])).label,
    ).toBe("Searched for a tool that can find issues.");
    expect(
      getSearchToolsActivity(searchPart("input-available", [{ use_case: "find issues." }])).label,
    ).toBe("Searching for a tool that can find issues…");
  });
});

describe("getViewAssetActivity", () => {
  it("stays open-ended while the attachment is being viewed", () => {
    expect(getViewAssetActivity(viewAssetPart("input-streaming"))).toEqual({
      icon: { type: "file" },
      label: "Viewing an attachment…",
    });
    expect(getViewAssetActivity(viewAssetPart("input-available")).label).toBe(
      "Viewing an attachment…",
    );
  });

  it("names the viewed file once settled", () => {
    expect(getViewAssetActivity(viewAssetPart("output-available"))).toEqual({
      icon: { type: "file" },
      label: "Viewed deck.pdf.",
    });
  });

  it("falls back to the generic noun when the file name is blank", () => {
    expect(getViewAssetActivity(viewAssetPart("output-available", " ")).label).toBe(
      "Viewed an attachment.",
    );
  });

  it("says it read the transcript when the viewed asset is a video", () => {
    const part = viewAssetPart("output-available", "demo.mp4");
    const videoPart = {
      ...part,
      output: { ...part.output, video: { durationMs: 65_000, fromMs: 0, toMs: 65_000 } },
    } as unknown as Parameters<typeof getViewAssetActivity>[0];

    expect(getViewAssetActivity(videoPart)).toEqual({
      icon: { type: "file" },
      label: "Read the transcript of demo.mp4.",
    });
  });

  it.each([
    [{ durationMs: 180_000, fromMs: 42_000, toMs: 90_000 }, "Viewed 0:42 to 1:30 of demo.mp4."],
    [{ durationMs: 180_000, fromMs: 0, toMs: 60_000 }, "Viewed 0:00 to 1:00 of demo.mp4."],
    [{ durationMs: 180_000, fromMs: 120_000 }, "Viewed 2:00 to 3:00 of demo.mp4."],
    [{ fromMs: 0 }, "Read the transcript of demo.mp4."],
  ])("names the stretch of a video transcript that was read", (video, label) => {
    const part = viewAssetPart("output-available", "demo.mp4");
    const videoPart = {
      ...part,
      output: { ...part.output, video },
    } as unknown as Parameters<typeof getViewAssetActivity>[0];

    expect(getViewAssetActivity(videoPart).label).toBe(label);
  });

  it("reports a failed view", () => {
    expect(getViewAssetActivity(viewAssetPart("output-error")).label).toBe(
      "Couldn't view the attachment.",
    );
  });

  it.each([
    [{ delivery: "outline" }, "Opened the outline of report.pdf."],
    [
      { delivery: "text", range: { kind: "page", from: 3, to: 5 } },
      "Viewed pages 3–5 of report.pdf.",
    ],
    [{ delivery: "text", range: { kind: "page", from: 4, to: 4 } }, "Viewed page 4 of report.pdf."],
    [
      { delivery: "text", range: { kind: "slide", from: 2, to: 2 } },
      "Viewed slide 2 of report.pdf.",
    ],
    [
      { delivery: "text", range: { kind: "sheet", from: 1, to: 1, label: "Revenue" } },
      "Viewed the Revenue sheet of report.pdf.",
    ],
    [
      {
        delivery: "text",
        range: { kind: "sheet", from: 1, to: 1, label: "Revenue", rows: { from: 2, to: 50 } },
      },
      "Viewed rows 2–50 of report.pdf.",
    ],
    [
      { delivery: "text", range: { kind: "section", from: 3, to: 3, label: "Pricing" } },
      "Viewed the Pricing section of report.pdf.",
    ],
    [
      { delivery: "text", range: { kind: "segment", from: 3, to: 3, label: "2:05" } },
      "Viewed 2:05 of report.pdf.",
    ],
    [
      { delivery: "text", range: { kind: "segment", from: 2, to: 4 } },
      "Viewed 3 moments from report.pdf.",
    ],
  ])("names the part of the file that was read", (view, label) => {
    expect(getViewAssetActivity(viewAssetPart("output-available", "report.pdf", view)).label).toBe(
      label,
    );
  });
});

describe("getFindInAssetActivity", () => {
  it("names the query while searching", () => {
    expect(getFindInAssetActivity(findInAssetPart("input-available"))).toEqual({
      icon: { type: "search" },
      label: "Searching an attachment for revenue…",
    });
  });

  it("counts the places found once settled", () => {
    expect(getFindInAssetActivity(findInAssetPart("output-available")).label).toBe(
      "Found 2 places in report.pdf.",
    );
    expect(getFindInAssetActivity(findInAssetPart("output-available", 0)).label).toBe(
      "Found nothing in report.pdf.",
    );
  });

  it("reports a failed search", () => {
    expect(getFindInAssetActivity(findInAssetPart("output-error")).label).toBe(
      "Couldn't search the attachment.",
    );
  });
});

describe("getViewLinkActivity", () => {
  it("names the page's host while it is being read", () => {
    expect(getViewLinkActivity(viewLinkPart("input-streaming")).label).toBe("Reading a page…");
    expect(getViewLinkActivity(viewLinkPart("input-available"))).toEqual({
      icon: { type: "globe" },
      label: "Reading www.example.com…",
    });
  });

  it.each([
    [{ delivery: "text", title: "Pricing guide" }, "Read Pricing guide."],
    [{ delivery: "text" }, "Read www.example.com."],
    [{ delivery: "outline", title: "Pricing guide" }, "Read the outline of Pricing guide."],
    [
      { delivery: "text", title: "Pricing guide", range: { from: 2, to: 2 } },
      "Read part 2 of Pricing guide.",
    ],
    [
      { delivery: "text", title: "Pricing guide", range: { from: 2, to: 4 } },
      "Read parts 2–4 of Pricing guide.",
    ],
    [{ delivery: "unsupported", title: "Pricing guide" }, "Couldn't read Pricing guide."],
  ])("names what was read once settled", (view, label) => {
    expect(getViewLinkActivity(viewLinkPart("output-available", view)).label).toBe(label);
  });

  it("reports a failed or declined read", () => {
    expect(getViewLinkActivity(viewLinkPart("output-error")).label).toBe("Couldn't read the page.");
    expect(getViewLinkActivity(viewLinkPart("output-denied")).label).toBe(
      "You declined to read the page.",
    );
  });
});

describe("getFindInLinkActivity", () => {
  it("names the page and the query while searching", () => {
    expect(getFindInLinkActivity(findInLinkPart("input-streaming")).label).toBe(
      "Searching a page…",
    );
    expect(getFindInLinkActivity(findInLinkPart("input-available"))).toEqual({
      icon: { type: "search" },
      label: "Searching www.example.com for “annual billing”…",
    });
  });

  it("names the page by its title once settled, else by its host", () => {
    expect(getFindInLinkActivity(findInLinkPart("output-available", "Pricing guide")).label).toBe(
      "Searched Pricing guide for “annual billing”.",
    );
    expect(getFindInLinkActivity(findInLinkPart("output-available")).label).toBe(
      "Searched www.example.com for “annual billing”.",
    );
  });

  it("reports a failed search", () => {
    expect(getFindInLinkActivity(findInLinkPart("output-error")).label).toBe(
      "Couldn't search the page.",
    );
  });
});

describe("getRenderAssetPageActivity", () => {
  it("names the page once it has been looked at", () => {
    expect(getRenderAssetPageActivity(renderAssetPagePart("input-available")).label).toBe(
      "Looking at a page of an attachment…",
    );
    expect(getRenderAssetPageActivity(renderAssetPagePart("output-available"))).toEqual({
      icon: { type: "camera" },
      label: "Looked at page 4 of report.pdf.",
    });
  });
});

describe("getListEmojisActivity", () => {
  it.each([
    ["input-available", "Listing the emoji…"],
    ["output-available", "Listed the emoji."],
    ["output-error", "Couldn't list the emoji."],
    ["output-denied", "You declined to list the emoji."],
  ])("labels %s", (state, label) => {
    expect(getListEmojisActivity(listEmojisPart(state)).label).toBe(label);
  });
});

describe("getLookupEmojiActivity", () => {
  it("names the shortcode mid-sentence while the emoji is being looked up", () => {
    expect(getLookupEmojiActivity(lookupEmojiPart("input-available"))).toEqual({
      icon: { type: "smile" },
      label: "Looking up the :partyparrot: emoji…",
      labelShortcodes: true,
    });
  });

  it.each([
    ["a custom reaction key", "custom:tz9wq3k1m7x5c0bd82jvhr4n"],
    ["a bare name", "partyparrot"],
  ])("stays open-ended while looking up %s", (_, emoji) => {
    expect(getLookupEmojiActivity(lookupEmojiPart("input-available", undefined, [emoji]))).toEqual({
      icon: { type: "smile" },
      label: "Looking up an emoji…",
    });
  });

  it("stays open-ended while a partial shortcode is still streaming", () => {
    expect(
      getLookupEmojiActivity(lookupEmojiPart("input-streaming", undefined, [":partyp"])).label,
    ).toBe("Looking up an emoji…");
  });

  it("names the emoji mid-sentence once settled", () => {
    expect(getLookupEmojiActivity(lookupEmojiPart("output-available"))).toEqual({
      icon: { type: "smile" },
      label: "Looked up the :partyparrot: emoji.",
      labelShortcodes: true,
    });
  });

  it("counts the emoji while several are being looked up", () => {
    expect(
      getLookupEmojiActivity(lookupEmojiPart("input-available", undefined, [":a:", ":b:"])),
    ).toEqual({ icon: { type: "smile" }, label: "Looking up 2 emoji…" });
  });

  it.each([
    [[":shipit:", ":partyparrot:"], "Looked up the :shipit: and :partyparrot: emoji."],
    [[":a:", ":b:", ":c:"], "Looked up :a:, :b: and :c: emoji."],
  ])("names every emoji once several are settled", (emojis, label) => {
    expect(getLookupEmojiActivity(lookupEmojiPart("output-available", undefined, emojis))).toEqual({
      icon: { type: "smile" },
      label,
      labelShortcodes: true,
    });
  });

  it("says the emoji was not found", () => {
    const errorText = JSON.stringify({
      error: { _tag: "CustomEmojiNotFoundError", reference: "tada" },
    });

    expect(getLookupEmojiActivity(lookupEmojiPart("output-error", errorText))).toEqual({
      icon: { type: "alert" },
      label: "Couldn't find that emoji.",
    });
  });

  it("reports any other failure plainly", () => {
    expect(getLookupEmojiActivity(lookupEmojiPart("output-error", "boom")).label).toBe(
      "Couldn't look up the emoji.",
    );
  });

  it("reports a declined lookup", () => {
    expect(getLookupEmojiActivity(lookupEmojiPart("output-denied"))).toEqual({
      icon: { type: "ban" },
      label: "You declined to look up the emoji.",
    });
  });
});

describe("getMultiChoiceActivity", () => {
  it("stays open-ended while the questions are still the user's to answer", () => {
    expect(getMultiChoiceActivity(multiChoicePart("input-available")).label).toBe(
      "Asking question…",
    );
    expect(getMultiChoiceActivity(multiChoicePart("approval-requested")).label).toBe(
      "Asking question…",
    );
  });

  it("closes the sentence once the questions are answered or abandoned", () => {
    expect(getMultiChoiceActivity(multiChoicePart("output-available")).label).toBe(
      "Asked 1 question.",
    );
    expect(getMultiChoiceActivity(multiChoicePart("output-error")).label).toBe("Questions failed.");
    expect(getMultiChoiceActivity(multiChoicePart("output-denied")).label).toBe(
      "Questions declined.",
    );
  });
});

describe("getConnectionActivity", () => {
  it("presents web search before its metadata loads", () => {
    expect(
      getConnectionActivity(
        connectionPart("input-available", "connected", undefined, "composio_search"),
        undefined,
      ),
    ).toStrictEqual({ icon: { type: "search" }, label: "Requesting access to Web search…" });
  });

  it("stays open-ended while the connection is still pending", () => {
    expect(getConnectionActivity(connectionPart("input-available"), GMAIL_TOOLKIT).label).toBe(
      "Requesting access to Gmail…",
    );
    expect(getConnectionActivity(connectionPart("approval-requested"), GMAIL_TOOLKIT).label).toBe(
      "Requesting access to Gmail…",
    );
  });

  it("closes the sentence on every settled outcome", () => {
    const label = (outcome: (typeof CONNECTION_OUTCOMES)[number]) =>
      getConnectionActivity(connectionPart("output-available", outcome), GMAIL_TOOLKIT).label;

    expect(label("connected")).toBe("Connected Gmail.");
    expect(label("alreadyConnected")).toBe("Gmail was already connected.");
    expect(label("cancelled")).toBe("Declined to connect Gmail.");
    expect(getConnectionActivity(connectionPart("output-error"), GMAIL_TOOLKIT).label).toBe(
      "Connection request failed.",
    );
  });

  it("does not double the period on a failure reason that already ends one", () => {
    const failureLabel = (reason: string) =>
      getConnectionActivity(connectionPart("output-available", "failed", reason), GMAIL_TOOLKIT)
        .label;

    expect(failureLabel("The user closed the popup.")).toBe(
      "Couldn't connect Gmail: The user closed the popup.",
    );
    expect(failureLabel("The user closed the popup")).toBe(
      "Couldn't connect Gmail: The user closed the popup.",
    );
  });
});

describe("getMultiExecuteActivity", () => {
  it("closes the sentence once the actions have settled", () => {
    const settled = (providers: ToolProvider[], totalCalls: number) =>
      getMultiExecuteActivity({
        state: "output-available",
        totalCalls,
        providers,
        metadataReady: true,
      }).label;

    expect(settled([GMAIL], 1)).toBe("Used Gmail.");
    expect(settled([GMAIL], 3)).toBe("Used Gmail 3 times.");
    expect(settled([GMAIL, LINEAR], 4)).toBe("Used Gmail and Linear across 4 actions.");
  });

  it("closes the sentence even before the toolkit names resolve", () => {
    expect(
      getMultiExecuteActivity({
        state: "output-available",
        totalCalls: 2,
        providers: [],
        metadataReady: false,
      }).label,
    ).toBe("Used connected apps.");
  });

  it("presents the search provider as first-party web search", () => {
    const activity = (state: string, totalCalls = 1) =>
      getMultiExecuteActivity({
        state,
        totalCalls,
        providers: [COMPOSIO_SEARCH],
        metadataReady: true,
      });

    expect(activity("input-available")).toStrictEqual({
      icon: { type: "search" },
      label: "Searching the web…",
    });
    expect(activity("output-available")).toStrictEqual({
      icon: { type: "search" },
      label: "Searched the web.",
    });
    expect(activity("output-available", 4).label).toBe("Searched the web 4 times.");
    expect(activity("output-error").label).toBe("Couldn't search the web. Try again.");
    expect(activity("output-denied").label).toBe("You declined the web search.");
  });

  it("labels a single search call with its own query", () => {
    const call = {
      index: 0,
      toolSlug: "COMPOSIO_SEARCH_WEB",
      query: "hayden bleasel",
      sources: [],
    };

    expect(getWebSearchActivity({ state: "input-available", call }).label).toBe(
      "Searching the web for hayden bleasel…",
    );
    expect(getWebSearchActivity({ state: "output-available", call }).label).toBe(
      "Searched the web for hayden bleasel.",
    );
    expect(getWebSearchActivity({ state: "output-error", call }).label).toBe(
      "Couldn't search the web. Try again.",
    );
  });

  it("renders the query as a non-mono phrase segment", () => {
    const call = { index: 0, toolSlug: "COMPOSIO_SEARCH_WEB", query: "one", sources: [] };

    expect(getWebSearchActivity({ state: "output-available", call }).labelParts).toStrictEqual([
      { kind: "text", text: "Searched the web for " },
      { kind: "phrase", text: "one" },
      { kind: "text", text: "." },
    ]);
  });

  it("describes a query-less fetch call as reading pages", () => {
    const source = (hostname: string) => ({ hostname, url: `https://${hostname}/a` });
    const call = (sources: { hostname: string; url: string }[]) => ({
      index: 0,
      toolSlug: "COMPOSIO_SEARCH_FETCH_URL_CONTENT",
      sources,
    });

    expect(getWebSearchActivity({ state: "output-available", call: call([]) })).toStrictEqual({
      icon: { type: "bookOpen" },
      label: "Read the page.",
    });
    expect(
      getWebSearchActivity({ state: "output-available", call: call([source("vercel.com")]) }).label,
    ).toBe("Read vercel.com.");
    expect(
      getWebSearchActivity({
        state: "output-available",
        call: call([source("vercel.com"), source("ai-sdk.dev")]),
      }).label,
    ).toBe("Read 2 pages.");
    expect(getWebSearchActivity({ state: "input-available", call: call([]) }).label).toBe(
      "Reading a page…",
    );
  });

  it("gives every search call its own row, keeping the connected app row in place", () => {
    const call = (index: number) => ({ index, toolSlug: "COMPOSIO_SEARCH_WEB", sources: [] });
    const rowsOf = (entries: { toolSlug: string; metadata: ToolProvider }[], calls: number) =>
      getMultiExecuteRows({
        calls: Array.from({ length: calls }, (_, index) => call(index)),
        usage: getToolUsage(entries),
        metadataReady: true,
      }).map((row) => (row.kind === "webSearch" ? `search-${row.call.index}` : row.kind));

    expect(
      rowsOf(
        [
          { toolSlug: "COMPOSIO_SEARCH_WEB", metadata: COMPOSIO_SEARCH },
          { toolSlug: "COMPOSIO_SEARCH_WEB", metadata: COMPOSIO_SEARCH },
          { toolSlug: "LINEAR_LIST_ISSUES", metadata: LINEAR },
        ],
        2,
      ),
    ).toStrictEqual(["search-0", "search-1", "connectedApps"]);

    expect(
      rowsOf(
        [
          { toolSlug: "LINEAR_LIST_ISSUES", metadata: LINEAR },
          { toolSlug: "COMPOSIO_SEARCH_WEB", metadata: COMPOSIO_SEARCH },
        ],
        1,
      ),
    ).toStrictEqual(["connectedApps", "search-0"]);

    expect(rowsOf([{ toolSlug: "LINEAR_LIST_ISSUES", metadata: LINEAR }], 0)).toStrictEqual([
      "connectedApps",
    ]);
  });

  it("keeps one combined row until the toolkit names resolve", () => {
    const entries = [{ toolSlug: "COMPOSIO_SEARCH_WEB", metadata: COMPOSIO_SEARCH }];

    expect(
      getMultiExecuteRows({ calls: [], usage: getToolUsage(entries), metadataReady: false }),
    ).toStrictEqual([{ kind: "combined" }]);
    expect(
      getMultiExecuteRows({
        calls: [],
        usage: getToolUsage([{ toolSlug: "UNKNOWN" }]),
        metadataReady: true,
      }),
    ).toStrictEqual([{ kind: "combined" }]);
  });

  it("keeps web search separate from connected app counts", () => {
    const usage = getToolUsage([
      { toolSlug: "COMPOSIO_SEARCH_QUERY", metadata: COMPOSIO_SEARCH },
      { toolSlug: "COMPOSIO_SEARCH_QUERY", metadata: COMPOSIO_SEARCH },
      { toolSlug: "LINEAR_LIST_ISSUES", metadata: LINEAR },
    ]);

    expect(usage.webSearchCalls).toBe(2);
    expect(usage.connectedAppCalls).toBe(1);
    expect(usage.connectedAppProviders.map(({ name }) => name)).toEqual(["Linear"]);
    expect(usage.providers.map(({ name }) => name)).toEqual(["Web search", "Linear"]);
  });

  it("uses the first-party name when web search is mixed with another provider", () => {
    expect(
      getMultiExecuteActivity({
        state: "output-available",
        totalCalls: 2,
        providers: [COMPOSIO_SEARCH, LINEAR],
        metadataReady: true,
      }).label,
    ).toBe("Used Web search and Linear across 2 actions.");
  });
});

describe("getTodoActivity", () => {
  it("reports a failed update against the todos", () => {
    expect(getTodoActivity(todoPart("output-error")).label).toBe(
      "Couldn't update the todos. Try again.",
    );
  });

  it("stays open-ended while streaming with no item in progress", () => {
    expect(getTodoActivity(todoPart("input-streaming", TODOS)).label).toBe("Updating the todos…");
  });

  it("says the todos were cleared when the settled list is empty", () => {
    expect(getTodoActivity(todoPart("output-available", [])).label).toBe("Cleared the todos.");
  });

  it("counts completed todos once the update settles", () => {
    expect(getTodoActivity(todoPart("output-available", TODOS)).label).toBe(
      "Updated the todos. 2 of 3 done.",
    );
  });
});

describe("getUpdateTodoStatusActivity", () => {
  it("names the verb for the requested status once settled", () => {
    expect(getUpdateTodoStatusActivity(updateTodoPart("output-available", "pending")).label).toBe(
      'Reopened the todo "Write the migration". 1 of 2 done.',
    );
    expect(
      getUpdateTodoStatusActivity(updateTodoPart("output-available", "in_progress")).label,
    ).toBe('Started the todo "Write the migration". 1 of 2 done.');
  });

  it("stays open-ended while streaming", () => {
    expect(getUpdateTodoStatusActivity(updateTodoPart("input-streaming")).label).toBe(
      "Updating a todo…",
    );
  });
});

describe("getReasoningActivity", () => {
  it("marks a heading-only step as ongoing while it is still streaming", () => {
    expect(getReasoningActivity(reasoningPart("provisionalHeading", "streaming")).label).toBe(
      "Planning the retry ladder…",
    );
    expect(getReasoningActivity(reasoningPart("closedHeadingOnly", "streaming")).label).toBe(
      "Planning the retry ladder…",
    );
  });

  it("closes a heading-only step once it settles", () => {
    expect(getReasoningActivity(reasoningPart("provisionalHeading", "done")).label).toBe(
      "Planning the retry ladder.",
    );
    expect(getReasoningActivity(reasoningPart("closedHeadingOnly", "done")).label).toBe(
      "Planning the retry ladder.",
    );
  });

  it("keeps the existing wording for a step that has a body", () => {
    expect(getReasoningActivity(reasoningPart("descriptiveWithDetail", "streaming")).label).toBe(
      "Thinking about the retry ladder…",
    );
    expect(getReasoningActivity(reasoningPart("descriptiveWithDetail", "done")).label).toBe(
      "Thought about the retry ladder.",
    );
  });
});

describe("getMultiExecuteToolSlugs", () => {
  it("yields nothing while the input is still streaming so truncated slugs never resolve", () => {
    expect(
      getMultiExecuteToolSlugs(
        multiExecutePart("input-streaming", [{ tool_slug: "GMAIL_FETCH_EM" }]),
      ),
    ).toEqual([]);
  });

  it("yields the slugs once the input is complete", () => {
    expect(
      getMultiExecuteToolSlugs(
        multiExecutePart("input-available", [{ tool_slug: "GMAIL_FETCH_EMAILS" }]),
      ),
    ).toEqual(["GMAIL_FETCH_EMAILS"]);
  });
});

const TERMINAL_PUNCTUATION = /[.?…]$/;

const REASONING_SHAPES = Object.keys(REASONING_TEXT) as ReasoningShape[];

const EVERY_STEP_LABEL = [
  ...TOOL_PART_STATES.flatMap((state) => [
    {
      name: `search.query.${state}`,
      activity: getSearchToolsActivity(searchPart(state, [{ use_case: "find issues" }])),
    },
    { name: `search.noQuery.${state}`, activity: getSearchToolsActivity(searchPart(state)) },
    {
      name: `search.manyQueries.${state}`,
      activity: getSearchToolsActivity(searchPart(state, [{ use_case: "a" }, { use_case: "b" }])),
    },
    { name: `workbench.thought.${state}`, activity: getWorkbenchActivity(workbenchPart(state)) },
    {
      name: `workbench.noThought.${state}`,
      activity: getWorkbenchActivity(workbenchPart(state, undefined)),
    },
    { name: `viewAsset.${state}`, activity: getViewAssetActivity(viewAssetPart(state)) },
    { name: `findInAsset.${state}`, activity: getFindInAssetActivity(findInAssetPart(state)) },
    { name: `viewLink.${state}`, activity: getViewLinkActivity(viewLinkPart(state)) },
    { name: `findInLink.${state}`, activity: getFindInLinkActivity(findInLinkPart(state)) },
    {
      name: `renderAssetPage.${state}`,
      activity: getRenderAssetPageActivity(renderAssetPagePart(state)),
    },
    { name: `lookupEmoji.${state}`, activity: getLookupEmojiActivity(lookupEmojiPart(state)) },
    {
      name: `lookupEmoji.many.${state}`,
      activity: getLookupEmojiActivity(lookupEmojiPart(state, undefined, [":a:", ":b:", ":c:"])),
    },
    { name: `listEmojis.${state}`, activity: getListEmojisActivity(listEmojisPart(state)) },
    { name: `todos.${state}`, activity: getTodoActivity(todoPart(state, TODOS)) },
    {
      name: `updateTodoStatus.${state}`,
      activity: getUpdateTodoStatusActivity(updateTodoPart(state)),
    },
    { name: `multiChoice.one.${state}`, activity: getMultiChoiceActivity(multiChoicePart(state)) },
    {
      name: `multiChoice.many.${state}`,
      activity: getMultiChoiceActivity(
        multiChoicePart(state, [{ question: "a" }, { question: "b" }]),
      ),
    },
    {
      name: `multiExecute.oneProvider.${state}`,
      activity: getMultiExecuteActivity({
        state,
        totalCalls: 1,
        providers: [GMAIL],
        metadataReady: true,
      }),
    },
    {
      name: `multiExecute.repeated.${state}`,
      activity: getMultiExecuteActivity({
        state,
        totalCalls: 3,
        providers: [GMAIL],
        metadataReady: true,
      }),
    },
    {
      name: `multiExecute.manyProviders.${state}`,
      activity: getMultiExecuteActivity({
        state,
        totalCalls: 4,
        providers: [GMAIL, LINEAR],
        metadataReady: true,
      }),
    },
    {
      name: `multiExecute.pendingMetadata.${state}`,
      activity: getMultiExecuteActivity({
        state,
        totalCalls: 2,
        providers: [],
        metadataReady: false,
      }),
    },
    ...CONNECTION_OUTCOMES.flatMap((outcome) => [
      {
        name: `connection.named.${outcome}.${state}`,
        activity: getConnectionActivity(connectionPart(state, outcome), GMAIL_TOOLKIT),
      },
      {
        name: `connection.unnamed.${outcome}.${state}`,
        activity: getConnectionActivity(connectionPart(state, outcome), undefined),
      },
    ]),
  ]),
  ...REASONING_SHAPES.flatMap((shape) =>
    (["streaming", "done"] as const).map((state) => ({
      name: `reasoning.${shape}.${state}`,
      activity: getReasoningActivity(reasoningPart(shape, state)),
    })),
  ),
];

const HARNESS_IMAGE_OUTPUT = {
  result: { assetId: "tz9wq3k1m7x5c0bd82jvhr4n", fileName: "IMG_5316.png", delivery: "native" },
  images: ["/reintersect/sandbox/.reintersect/harness-images/view-1-1.png"],
  note: "Open each file listed under images to look at it.",
};

const settledPart = <Part>(type: string, output: unknown, input: unknown = {}) =>
  ({ type, state: "output-available", toolCallId: `${type}-settled`, input, output }) as Part;

describe("a settled step whose output lacks its usual fields", () => {
  it("labels attachment reads from a nested harness result without throwing", () => {
    expect(getViewAssetActivity(settledPart("tool-ViewAsset", HARNESS_IMAGE_OUTPUT)).label).toBe(
      "Viewed an attachment.",
    );
    expect(getViewAssetActivity(settledPart("tool-ViewAsset", undefined)).label).toBe(
      "Viewed an attachment.",
    );
    expect(
      getRenderAssetPageActivity(settledPart("tool-RenderAssetPage", HARNESS_IMAGE_OUTPUT)).label,
    ).toBe("Looked at a page of an attachment.");
    expect(getFindInAssetActivity(settledPart("tool-FindInAsset", {})).label).toBe(
      "Searched an attachment.",
    );
  });

  it("labels emoji lookups and page reads from empty outputs", () => {
    expect(
      getLookupEmojiActivity(settledPart("tool-LookupEmoji", HARNESS_IMAGE_OUTPUT)).label,
    ).toBe("Looked up the emoji.");
    expect(getViewLinkActivity(settledPart("tool-ViewLink", {})).label).toBe("Read a page.");
    expect(
      getViewLinkActivity(settledPart("tool-ViewLink", { delivery: "unsupported" })).label,
    ).toBe("Couldn't read the page.");
    expect(getFindInLinkActivity(settledPart("tool-FindInLink", {})).label).toBe(
      "Searched a page.",
    );
  });

  it("labels a connection whose outcome or reason is missing", () => {
    expect(
      getConnectionActivity(settledPart("tool-createConnection", {}), GMAIL_TOOLKIT).label,
    ).toBe("Requested access to Gmail.");
    expect(
      getConnectionActivity(
        settledPart("tool-createConnection", { outcome: "failed" }),
        GMAIL_TOOLKIT,
      ).label,
    ).toBe("Connection request failed.");
  });
});

describe("every chain step label", () => {
  it.each(EVERY_STEP_LABEL)("ends $name in a period or an ellipsis", ({ activity }) => {
    expect(activity.label).toMatch(TERMINAL_PUNCTUATION);
  });
});

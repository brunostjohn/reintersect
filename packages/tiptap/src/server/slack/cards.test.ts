import type { JSONContent } from "@tiptap/core";
import type { SlackRenderResources } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import { connectViewReferenceKey } from "@reintersect/effect/schema";
import { Option } from "effect";
import {
  documentNode,
  makeIntegrationBlockNode,
  makePollNode,
  paragraphNode,
  parseReferenceUrl,
  textNode,
} from "#isomorphic/index.ts";
import { EMPTY_SLACK_RESOURCES, SLACK_MAX_CARDS, tiptapToSlack } from "./index.ts";

const VIEW = "https://shared.reintersect.com/connect/cn_8f2k/k3y";
const CONVO = `${VIEW}/c/post_91`;
const GLYPHS = "https://shared.reintersect.com/slack";
const SLACK_THREAD = "https://acme.slack.com/archives/C07ACME42/p1790870400000100";
const LINEAR = "https://linear.app/reintersect/issue/PLT-482/lease-renewal-drops-under-load";
const GITHUB = "https://github.com/reintersect/app/pull/1874";
const BULL = "https://docs.bullmq.io/guide/workers/stalled-jobs";
const OG_IMAGE = "https://api.reintersect.com/connect/link-image/cn/k/post_91/page_1?w=1024&f=jpeg";
const DECIDED = 1_790_951_400;
const WHY_LINEAR =
  "Tracks the bug behind Friday's double runs, which the heartbeat change in this thread is meant to close.";

const FOOTER = {
  type: "context",
  elements: [{ type: "mrkdwn", text: `<${CONVO}|View in full on Reintersect>` }],
};

const LOSSY_FOOTER = {
  type: "context",
  elements: [
    { type: "mrkdwn", text: `Some of this only renders in Reintersect · <${CONVO}|View in full>` },
  ],
};

const glyph = (name: string, alt: string) => ({
  type: "image",
  image_url: `${GLYPHS}/${name}.png`,
  alt_text: alt,
});

const md = (text: string) => ({ type: "mrkdwn", text });

const context = (...elements: ReadonlyArray<unknown>) => ({ type: "context", elements });

const section = (text: string, accessory?: unknown) => ({
  type: "section",
  text: md(text),
  ...(accessory === undefined ? {} : { accessory }),
});

const block = (type: string, attrs: Record<string, unknown>): JSONContent => ({ type, attrs });

const linear = block("referenceBlock", {
  provider: "linear",
  identifier: "PLT-482",
  url: LINEAR,
  title: "Lease renewal drops under load",
});

const github = block("referenceBlock", {
  provider: "github",
  identifier: "reintersect/app#1874",
  url: GITHUB,
  title: "Renew job leases from a heartbeat",
});

const bullAttrs = {
  ...Option.getOrThrow(Option.fromNullable(parseReferenceUrl(BULL, { appOrigins: [] }))),
  title: "Stalled jobs",
};

const web = block("referenceBlock", bullAttrs);

const decision = (id: string, title: string) =>
  block("referenceBlock", {
    provider: "reintersect",
    identifier: `decision:${id}`,
    url: `${CONVO}?from=slack_card#decision`,
    title,
  });

const reference = (key: string, fields: Partial<SlackRenderResources["references"][string]>) => ({
  [key]: {
    title: null,
    description: null,
    siteName: null,
    imageUrl: null,
    settledAt: null,
    ...fields,
  },
});

const RESOURCES: SlackRenderResources = {
  ...EMPTY_SLACK_RESOURCES,
  references: {
    ...reference("linear:PLT-482", { why: { line: WHY_LINEAR, quote: null } }),
    ...reference(connectViewReferenceKey(bullAttrs), {
      title: "Stalled jobs",
      description:
        "A job is marked stalled when the worker processing it stops renewing its lock before the lock expires.",
      siteName: "BullMQ",
      imageUrl: OG_IMAGE,
    }),
    ...reference("reintersect:post:post_88", { settledAt: DECIDED }),
  },
  decisions: {
    dec_current: {
      title: "Renew job leases from a heartbeat",
      status: "current",
      outcome:
        "Workers renew their lease every 10 seconds from a separate timer, so long jobs keep their lock.",
      owners: ["Maya Chen", "Tomás Ruiz"],
      decidedAt: DECIDED,
    },
    dec_old: {
      title: "Retry stalled jobs after 30 seconds",
      status: "superseded",
      outcome: "Retry after 30 seconds.",
      owners: [],
      decidedAt: DECIDED,
    },
  },
  calls: {
    call_77: {
      title: "Acme weekly sync",
      statusLine: "Ended · 42 min · 5 people",
      url: `${CONVO}?from=slack_card#call-call_77`,
      summaryUrl: `${CONVO}/call/call_77?from=slack_card`,
    },
  },
  quotes: {
    "reply:reply_1": {
      authorName: "Tomás Ruiz",
      url: SLACK_THREAD,
      conversationTitle: "Retry storms on Friday",
      editedSince: true,
    },
  },
  files: {
    file_0: {
      kind: "image",
      name: "stalled.png",
      mimeType: "image/png",
      size: 2048,
      url: "https://api.reintersect.com/connect/asset/cn/k/file_0?w=1600&f=jpeg",
      posterUrl: null,
      durationMs: null,
      viewerUrl: CONVO,
    },
    file_3: {
      kind: "file",
      name: "retry-storm-timeline.pdf",
      mimeType: "application/pdf",
      size: 1_258_291,
      url: "https://api.reintersect.com/connect/asset/cn/k/file_3?download=1",
      posterUrl: null,
      durationMs: null,
      viewerUrl: CONVO,
    },
    file_9: {
      kind: "video",
      name: "repro.mp4",
      mimeType: "video/mp4",
      size: 4096,
      url: `${CONVO}?video=file_9&t=0&from=slack_card`,
      posterUrl: "https://api.reintersect.com/connect/asset/cn/k/file_9?w=1600&f=jpeg",
      durationMs: 151_000,
      viewerUrl: CONVO,
    },
  },
};

const render = (nodes: ReadonlyArray<JSONContent>, safeBlocks = false) =>
  tiptapToSlack({
    type: "posts",
    content: documentNode([...nodes]),
    viewUrl: CONVO,
    resources: RESOURCES,
    glyphBaseUrl: GLYPHS,
    safeBlocks,
  });

describe("tiptapToSlack cards", () => {
  it("renders a connector reference with its why-line (P1)", () => {
    const result = render([linear]);

    expect(result.blocks).toEqual([
      context(glyph("linear", "Linear"), md("Linear issue · PLT-482")),
      section(`*<${LINEAR}|Lease renewal drops under load>*`),
      context(glyph("why", "Why it matters"), md(WHY_LINEAR)),
      FOOTER,
    ]);
    expect(result.text).toBe("Linear issue PLT-482: Lease renewal drops under load");
  });

  it("renders a connector reference without a why-line and never its state (P1)", () => {
    expect(render([github]).blocks).toEqual([
      context(glyph("github", "GitHub"), md("GitHub pull request · reintersect/app#1874")),
      section(`*<${GITHUB}|Renew job leases from a heartbeat>*`),
      FOOTER,
    ]);
  });

  it("renders a crawled web page with its site, description and preview image (P1)", () => {
    expect(render([web]).blocks).toEqual([
      context(glyph("web", "Web page"), md("BullMQ · docs.bullmq.io")),
      section(
        `*<${bullAttrs.url}|Stalled jobs>*\nA job is marked stalled when the worker processing it stops renewing its lock before the lock expires.`,
        { type: "image", image_url: OG_IMAGE, alt_text: "Preview image for Stalled jobs" },
      ),
      FOOTER,
    ]);
  });

  it("shows a web page's quote in place of its description once a why-line lands", () => {
    const result = tiptapToSlack({
      type: "posts",
      content: documentNode([web]),
      viewUrl: CONVO,
      glyphBaseUrl: GLYPHS,
      resources: {
        ...RESOURCES,
        references: {
          [connectViewReferenceKey(bullAttrs)]: {
            ...RESOURCES.references[connectViewReferenceKey(bullAttrs)],
            title: "Stalled jobs",
            description: "Unused description",
            siteName: "BullMQ",
            imageUrl: null,
            settledAt: null,
            why: {
              line: "Explains the double runs Maya saw.",
              quote: "Long synchronous work stops the worker from renewing the lock.",
            },
          },
        },
      },
    });

    expect(result.blocks).toEqual([
      context(glyph("web", "Web page"), md("BullMQ · docs.bullmq.io")),
      section(
        `*<${bullAttrs.url}|Stalled jobs>*\n> Long synchronous work stops the worker from renewing the lock.`,
      ),
      context(glyph("why", "Why it matters"), md("Explains the double runs Maya saw.")),
      FOOTER,
    ]);
  });

  it("renders a shared conversation with its settled date (P1)", () => {
    const conversation = block("referenceBlock", {
      provider: "reintersect",
      identifier: "post:post_88",
      url: SLACK_THREAD,
      title: "Retry storms on Friday",
    });

    expect(render([conversation]).blocks).toEqual([
      context(
        glyph("conversation", "Reintersect"),
        md(`Conversation · Settled <!date^${DECIDED}^{date_short}|Oct 2>`),
      ),
      section(`*<${SLACK_THREAD}|Retry storms on Friday>*`),
      FOOTER,
    ]);
  });

  it("renders current and superseded decisions (P2)", () => {
    expect(
      render([
        decision("dec_current", "Renew job leases from a heartbeat"),
        decision("dec_old", "Retry stalled jobs after 30 seconds"),
      ]).blocks,
    ).toEqual([
      context(glyph("decision", "Decision"), md("Decision · Current")),
      section(
        `*<${CONVO}?from=slack_card#decision|Renew job leases from a heartbeat>*\nWorkers renew their lease every 10 seconds from a separate timer, so long jobs keep their lock.`,
      ),
      context(md(`Owners: Maya Chen, Tomás Ruiz · <!date^${DECIDED}^{date_short}|Oct 2, 2026>`)),
      context(glyph("decision", "Decision"), md("Decision · Superseded")),
      section(`*<${CONVO}?from=slack_card#decision|Retry stalled jobs after 30 seconds>*`),
      FOOTER,
    ]);
  });

  it("renders a call reference and a call quote with the summary link (P3)", () => {
    const callReference = block("referenceBlock", {
      provider: "reintersect",
      identifier: "call:call_77",
      url: `${CONVO}?from=slack_card#call-call_77`,
      title: "Acme weekly sync",
    });
    const callQuote: JSONContent = {
      type: "quote",
      attrs: {
        source: {
          kind: "call",
          id: "call_77",
          postId: "post_91",
          fromSeq: 4,
          toSeq: 5,
          startMs: 754_000,
          spokenAt: null,
        },
        anchor: { exact: "twice", prefix: "", suffix: "", start: 0 },
      },
      content: [
        paragraphNode([
          textNode("Dana Okafor · Acme", [{ type: "bold" }]),
          textNode(": If a job runs twice we bill twice, so this one matters to us."),
        ]),
      ],
    };

    expect(render([callReference, callQuote]).blocks).toEqual([
      context(glyph("call", "Call"), md("Call · Ended · 42 min · 5 people")),
      section(`*<${CONVO}?from=slack_card#call-call_77|Acme weekly sync>*`),
      context(
        glyph("call", "Call"),
        md(
          `Quoting *Acme weekly sync* at 12:34 · <${CONVO}/call/call_77?from=slack_card|Open the summary>`,
        ),
      ),
      {
        type: "rich_text",
        elements: [
          {
            type: "rich_text_quote",
            elements: [
              { type: "text", text: "Dana Okafor · Acme", style: { bold: true } },
              {
                type: "text",
                text: ": If a job runs twice we bill twice, so this one matters to us.",
              },
            ],
          },
        ],
      },
      FOOTER,
    ]);
  });

  it("renders a conversation quote with its author and the unshared notice (P4)", () => {
    const quote: JSONContent = {
      type: "quote",
      attrs: {
        source: { kind: "reply", id: "reply_1" },
        anchor: { exact: "lock", prefix: "", suffix: "", start: 0 },
      },
      content: [paragraphNode([textNode("The lock is 30 seconds.")])],
    };
    const notice: JSONContent = {
      type: "blockquote",
      content: [paragraphNode([textNode("A quote from a conversation that is not shared here")])],
    };

    expect(render([quote, notice]).blocks).toEqual([
      context(
        glyph("quote", "Quote"),
        md(`Quoting *Tomás Ruiz* in <${SLACK_THREAD}|Retry storms on Friday> · Edited since`),
      ),
      {
        type: "rich_text",
        elements: [
          {
            type: "rich_text_quote",
            elements: [{ type: "text", text: "The lock is 30 seconds." }],
          },
        ],
      },
      context(glyph("quote", "Quote"), md("A quote from a conversation that is not shared here")),
      FOOTER,
    ]);
  });

  it("renders a poll as a static card (P5)", () => {
    const poll = makePollNode({
      id: "poll_window",
      question: "Which retry window should we ship first?",
      options: [
        { id: "a", label: "30 seconds" },
        { id: "b", label: "2 minutes" },
        { id: "c", label: "5 minutes" },
      ],
      allowMultiple: false,
      closesAt: null,
      published: true,
    });

    expect(render([poll]).blocks).toEqual([
      context(glyph("poll", "Poll"), md("Poll · Choose one answer")),
      section("*Which retry window should we ship first?*\n• 30 seconds\n• 2 minutes\n• 5 minutes"),
      context(md("Voting happens in Reintersect. Reply in this thread to share your pick.")),
      FOOTER,
    ]);
  });

  it("renders an integration block as its title and summary linking to the conversation", () => {
    const result = render([
      makeIntegrationBlockNode({
        blockId: "block_deploy",
        appId: "app_deploys",
        blockType: "deploy",
        title: "Deploy <web>",
        summary: "Ships main to production after approval.",
      }),
    ]);

    expect(result.blocks).toEqual([
      section(`*<${CONVO}|Deploy &lt;web&gt;>*\nShips main to production after approval.`),
      FOOTER,
    ]);
    expect(result.text).toBe("Deploy &lt;web&gt;: Ships main to production after approval.");
  });

  it("right-aligns numeric columns of a native table (P6)", () => {
    const cell = (type: string, text: string) => ({
      type,
      content: [paragraphNode([textNode(text)])],
    });
    const table: JSONContent = {
      type: "table",
      content: [
        ["Queue", "Stalled", "Ran twice"].map((text) => cell("tableHeader", text)),
        ["invoices", "214", "37"].map((text) => cell("tableCell", text)),
        ["exports", "12", "0"].map((text) => cell("tableCell", text)),
      ].map((cells) => ({ type: "tableRow", content: cells })),
    };

    expect(render([table]).blocks[0]).toMatchObject({
      type: "table",
      column_settings: [{ is_wrapped: true }, { align: "right" }, { align: "right" }],
    });
  });

  it("renders an inline image, a file line and a video card (P7)", () => {
    expect(
      render([
        block("image", { id: "file_0", title: "Stalled jobs per minute", alt: null }),
        block("file", { id: "file_3", title: "retry-storm-timeline.pdf" }),
        block("video", { id: "file_9", title: "Repro of the double run", durationMs: 151_000 }),
      ]).blocks,
    ).toEqual([
      {
        type: "image",
        image_url: "https://api.reintersect.com/connect/asset/cn/k/file_0?w=1600&f=jpeg",
        alt_text: "Stalled jobs per minute",
      },
      context(
        glyph("file", "File"),
        md(
          "*<https://api.reintersect.com/connect/asset/cn/k/file_3?download=1|retry-storm-timeline.pdf>* · PDF · 1.2 MB",
        ),
      ),
      context(glyph("video", "Video"), md("Video · 2:31")),
      section(`*<${CONVO}?video=file_9&amp;t=0&amp;from=slack_card|Repro of the double run>*`, {
        type: "image",
        image_url: "https://api.reintersect.com/connect/asset/cn/k/file_9?w=1600&f=jpeg",
        alt_text: "Video poster for Repro of the double run",
      }),
      FOOTER,
    ]);
  });

  it("expands at most four cards and folds the rest and repeats into line forms (P8)", () => {
    const result = render([linear, github, web, decision("dec_old", "Retry"), linear, github]);
    const cards = result.blocks.filter(
      (candidate) => candidate.type === "context" && candidate.elements.length === 2,
    );

    expect(SLACK_MAX_CARDS).toBe(4);
    expect(cards).toHaveLength(SLACK_MAX_CARDS + 1);
    expect(result.blocks.at(-2)).toEqual({
      type: "rich_text",
      elements: [
        {
          type: "rich_text_section",
          elements: [
            {
              type: "link",
              url: LINEAR,
              text: "Lease renewal drops under load",
              style: { bold: true },
            },
            { type: "text", text: " · Linear issue PLT-482" },
            { type: "text", text: "\n\n" },
            {
              type: "link",
              url: GITHUB,
              text: "Renew job leases from a heartbeat",
              style: { bold: true },
            },
            { type: "text", text: " · GitHub pull request reintersect/app#1874" },
          ],
        },
      ],
    });
    expect(result.blocks.at(-1)).toEqual(FOOTER);
  });

  it("drops images, glyphs and native tables in safe blocks", () => {
    const result = render(
      [linear, block("image", { id: "file_0", title: "Chart", alt: null })],
      true,
    );

    expect(result.blocks).toEqual([
      context(md("Linear issue · PLT-482")),
      section(`*<${LINEAR}|Lease renewal drops under load>*`),
      context(md(WHY_LINEAR)),
      {
        type: "rich_text",
        elements: [
          {
            type: "rich_text_section",
            elements: [{ type: "link", url: CONVO, text: "image: Chart" }],
          },
        ],
      },
      FOOTER,
    ]);
    expect(JSON.stringify(result.blocks)).not.toContain(GLYPHS);
  });

  it("drops the why-line first when the block budget is tight and says so", () => {
    const filler = Array.from({ length: 35 }, () => ({ type: "horizontalRule" }));
    const result = render([...filler, paragraphNode([textNode("Before")]), linear]);

    expect(JSON.stringify(result.blocks)).toContain("Linear issue · PLT-482");
    expect(JSON.stringify(result.blocks)).not.toContain(WHY_LINEAR);
    expect(result.blocks.at(-1)).toEqual(LOSSY_FOOTER);
  });
});

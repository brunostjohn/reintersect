import type { JSONContent } from "@tiptap/core";
import type { ComponentProps } from "svelte";
import type { CustomEmojiAdapter, CustomEmojiRecord } from "#svelte/nodes/customEmoji/adapter.ts";
import type {
  AgentConversationMentionData,
  CircleMentionData,
  PersonMentionData,
  PostMentionData,
} from "#svelte/nodes/mention/types.ts";
import { render } from "svelte/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { settledQuery } from "#svelte/adapters/reactiveQuery.ts";
import { mentionDataStub } from "#svelte/nodes/mention/mentionDataFixtures.ts";
import ServerContentHost from "./ServerContentHost.test.svelte";

const SENT_AT = 1_790_000_872_000;

const CLOSES_AT = Date.UTC(2026, 9, 2, 17, 30);

const BLOCK_TAGS =
  /<(address|article|aside|blockquote|div|dl|fieldset|figure|footer|form|h[1-6]|header|hr|main|nav|ol|p|pre|section|table|ul)\b/u;

const PARAGRAPHS = /<p\b[^>]*>([\s\S]*?)<\/p>/gu;

const NESTED_ANCHOR = /<a\b(?:(?!<\/a>)[\s\S])*?<a\b/u;

const HYDRATION_MARKERS = /<!--[\s\S]*?-->/gu;

const TABLE_MARKUP = /<div class="tableWrapper"><table\b[^>]*>[\s\S]*?<\/table><\/div>/u;

const PARSER_SAFE_TABLE =
  /^<div class="tableWrapper"><table\b[^>]*>(?:<colgroup>(?:<col\b[^>]*>)*<\/colgroup>)?<tbody>(?:<tr>(?:<t[hd]\b[^>]*>(?:<p>[^<]*<\/p>)+<\/t[hd]>)+<\/tr>)+<\/tbody><\/table><\/div>$/u;

const text = (value: string, marks?: JSONContent["marks"]): JSONContent => ({
  type: "text",
  text: value,
  ...(marks ? { marks } : {}),
});

const mention = (id: string, label: string, itemType: string): JSONContent => ({
  type: "mention",
  attrs: { id, text: label, itemType, emoji: null, contextLabel: null },
});

const doc = (...content: ReadonlyArray<JSONContent>): JSONContent => ({
  type: "doc",
  content: [...content],
});

const paragraph = (...content: ReadonlyArray<JSONContent>): JSONContent => ({
  type: "paragraph",
  content: [...content],
});

const person = (name: string, imageUrl?: string): PersonMentionData => ({
  name,
  imageUrl,
  imageSrcset: undefined,
  href: `/people/${name}`,
  role: null,
  subtitle: null,
  timeZone: null,
});

const PEOPLE = new Map([
  ["member_ada", person("Ada Lovelace")],
  ["member_grace", person("Grace Hopper", "https://cdn.test/grace.png")],
]);

const POST: PostMentionData = {
  title: doc(paragraph(text("Launch plan"))),
  content: null,
  createdAt: null,
  replyCount: 2,
  href: "/c/post_launch",
  circle: undefined,
  author: undefined,
};

const CIRCLE: CircleMentionData = {
  name: "Ops",
  emoji: "🛠️",
  description: null,
  href: "/circles/ops",
};

const AGENT_CONVERSATION: AgentConversationMentionData = {
  title: "Release triage",
  ownerName: "Ada Lovelace",
  messageCount: 4,
  lastMessageAt: null,
  sharedCount: 0,
  href: "/agents/conversations/conv_release",
};

const EMOJI: CustomEmojiRecord = {
  id: "emoji-1",
  name: "shipit",
  aliases: [],
  teamId: null,
  src: "https://cdn.test/shipit.png",
  srcset: undefined,
  animated: false,
  colourMap: null,
  meaning: null,
  caption: null,
  addedByMemberId: null,
  createdAt: 0,
  deletedAt: null,
};

const CUSTOM_EMOJI: CustomEmojiAdapter = {
  loading: false,
  all: [EMOJI],
  offered: [EMOJI],
  byId: (id) => (id === EMOJI.id ? EMOJI : undefined),
  byName: (name) => (name === EMOJI.name ? EMOJI : undefined),
  sourceOf: () => ({ kind: "workspace", name: "Acme" }),
  manageHref: () => undefined,
  imageResolver: () => EMOJI.src,
};

const INLINE_NODES = paragraph(
  text("Ping "),
  mention("member_ada", "Ada Lovelace", "person"),
  text(" and "),
  mention("member_grace", "Grace Hopper", "person"),
  text(" about "),
  mention("post_launch", "Launch plan", "post"),
  text(" in "),
  mention("team_ops", "Ops", "circle"),
  text(" with "),
  mention("conv_release", "Release triage", "agentConversation"),
  text(" and "),
  mention("reintersect", "Reintersect", "reintersect"),
  text(" and "),
  mention("thing_1", "Mystery", "somethingNew"),
  text(" "),
  { type: "customEmoji", attrs: { id: EMOJI.id, name: EMOJI.name } },
  { type: "emoji", attrs: { name: "tada" } },
  text(" "),
  {
    type: "externalReference",
    attrs: {
      provider: "github",
      identifier: "acme/repo#123",
      url: "https://github.com/acme/repo/pull/123",
      title: "Fix the TTL sweep",
    },
  },
  text(" "),
  { type: "videoMoment", attrs: { assetId: "file_repro", timeMs: 12_000, label: "stall" } },
  text(" and "),
  text("a link", [{ type: "link", attrs: { href: "https://example.com" } }]),
);

const linked = (node: JSONContent, href: string): JSONContent => ({
  ...node,
  marks: [{ type: "link", attrs: { href } }],
});

const LINKED_CHIPS = paragraph(
  linked(mention("member_ada", "Ada Lovelace", "person"), "https://example.com/ada"),
  text(" reviewed "),
  linked(
    {
      type: "externalReference",
      attrs: {
        provider: "github",
        identifier: "acme/repo#123",
        url: "https://github.com/acme/repo/pull/123",
        title: "Fix the TTL sweep",
      },
    },
    "https://example.com/pr",
  ),
  text(" per "),
  text("the docs", [{ type: "link", attrs: { href: "https://example.com/docs" } }]),
);

const CITED = paragraph(
  mention("member_ada", "Ada Lovelace", "person"),
  text(" said "),
  text("we ship Friday", [
    {
      type: "provenance",
      attrs: { sources: [{ kind: "post", ref: "post_launch", quote: "we ship Friday" }] },
    },
  ]),
);

const CALL_MESSAGE_QUOTE: JSONContent = {
  type: "quote",
  attrs: {
    source: {
      kind: "callMessage",
      id: "message-1",
      callId: "call-1",
      postId: "post-1",
      teamSlug: "launch",
      authorName: "Ada Lovelace",
      sentAt: SENT_AT,
    },
    anchor: { exact: "no launch", prefix: "", suffix: "", start: 0 },
  },
  content: [paragraph(text("no launch"))],
};

const POLL: JSONContent = {
  type: "poll",
  attrs: {
    id: "poll_1",
    question: "Ship on Friday?",
    options: [
      { id: "yes", label: "Yes" },
      { id: "no", label: "No" },
    ],
    allowMultiple: false,
    closesAt: CLOSES_AT,
    published: true,
  },
};

const tableCell = (type: "tableHeader" | "tableCell", value: string, align?: string) => ({
  type,
  ...(align ? { attrs: { align } } : {}),
  content: [paragraph(text(value))],
});

const TABLE: JSONContent = {
  type: "table",
  content: [
    {
      type: "tableRow",
      content: [tableCell("tableHeader", "Owner"), tableCell("tableHeader", "Seats", "right")],
    },
    {
      type: "tableRow",
      content: [tableCell("tableCell", "Northwind"), tableCell("tableCell", "18", "right")],
    },
  ],
};

const CODE_BLOCK: JSONContent = {
  type: "codeBlock",
  attrs: { language: "ts" },
  content: [text("const answer = 42;")],
};

const hostProps = (
  content: JSONContent,
  type: ComponentProps<typeof ServerContentHost>["type"] = "posts",
): ComponentProps<typeof ServerContentHost> => ({
  content,
  type,
  mentions: mentionDataStub({
    usePerson: (args) => settledQuery(PEOPLE.get(args().id)),
    usePost: () => settledQuery(POST),
    useCircle: () => settledQuery(CIRCLE),
    useAgentConversation: () => settledQuery(AGENT_CONVERSATION),
  }),
  customEmoji: CUSTOM_EMOJI,
  citations: { useCitationSource: () => settledQuery() },
});

const renderBody = (props: ComponentProps<typeof ServerContentHost>) =>
  render(ServerContentHost, { props }).body.replaceAll(" ", " ");

const blockMarkupInParagraphs = (body: string) =>
  Array.from(body.matchAll(PARAGRAPHS), ([, inner]) => inner ?? "").filter((inner) =>
    BLOCK_TAGS.test(inner),
  );

const tableOf = (body: string) =>
  TABLE_MARKUP.exec(body.replaceAll(HYDRATION_MARKERS, "").replaceAll("/>", ">"))?.[0];

const placementErrors = () =>
  vi
    .mocked(console.error)
    .mock.calls.map((call) => call.join(" "))
    .filter((line) => line.includes("node_invalid_placement_ssr"));

beforeEach(() => {
  vi.spyOn(console, "error");
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("server markup of rich content", () => {
  it("renders every inline node view with phrasing markup inside its paragraph", () => {
    const body = renderBody(hostProps(doc(INLINE_NODES)));

    expect(body).toContain("data-facehash");
    expect(body).toContain("https://cdn.test/grace.png");
    expect(body).toContain("https://cdn.test/shipit.png");
    expect(body).toContain('data-mention-type="agentConversation"');
    expect(body).toContain('data-mention-type="reintersect"');
    expect(body).toContain('data-mention-type="somethingNew"');
    expect(blockMarkupInParagraphs(body)).toEqual([]);
    expect(placementErrors()).toEqual([]);
  });

  it("keeps a linked mention or reference chip out of the link's anchor", () => {
    const body = renderBody(hostProps(doc(LINKED_CHIPS)));

    expect(body).toMatch(/<a\b[^>]*data-type="mention"/u);
    expect(body).toContain("https://github.com/acme/repo/pull/123");
    expect(body).toContain('href="https://example.com/docs"');
    expect(body).not.toContain("https://example.com/ada");
    expect(body).not.toContain("https://example.com/pr");
    expect(body).not.toMatch(NESTED_ANCHOR);
    expect(placementErrors()).toEqual([]);
  });

  it("renders cited text inside its paragraph without block markup", () => {
    const body = renderBody(hostProps(doc(CITED), "decisions"));

    expect(body).toContain("data-provenance");
    expect(blockMarkupInParagraphs(body)).toEqual([]);
    expect(placementErrors()).toEqual([]);
  });

  it("renders the desktop mention chip, never the phone drawer trigger", () => {
    const body = renderBody(hostProps(doc(paragraph(mention("member_ada", "Ada", "person")))));

    expect(body).toMatch(/<a\b[^>]*data-type="mention"/u);
    expect(body).not.toMatch(/<button\b[^>]*data-type="mention"/u);
  });

  it("prints a call message's send time in UTC inside a time element", () => {
    const body = renderBody(hostProps(doc(CALL_MESSAGE_QUOTE)));

    expect(body).toContain("Call chat · Ada Lovelace</span>");
    expect(body).toContain(
      `<time datetime="${new Date(SENT_AT).toISOString()}" class="rei-quote-time">2:27 PM UTC</time>`,
    );
  });

  it("prints a poll deadline in UTC inside a time element", () => {
    const body = renderBody(hostProps(doc(POLL)));

    expect(body).toContain(`datetime="${new Date(CLOSES_AT).toISOString()}"`);
    expect(body).toContain("Oct 2, 2026, 5:30 PM UTC</time>");
  });

  it.each([
    ["a post", "posts", doc(paragraph(text("Seats by customer")), TABLE)],
    [
      "a reply",
      "comments",
      doc(paragraph(mention("member_ada", "Ada Lovelace", "person"), text(" shared")), TABLE),
    ],
  ] as const)(
    "renders a table in %s as markup the browser parses unchanged",
    (_case, type, content) => {
      const body = renderBody(hostProps(content, type));
      const table = tableOf(body);

      expect(table).toMatch(PARSER_SAFE_TABLE);
      expect(table).toContain('style="text-align: right"');
      expect(tableOf(renderBody(hostProps(content, type)))).toBe(table);
      expect(blockMarkupInParagraphs(body)).toEqual([]);
      expect(placementErrors()).toEqual([]);
    },
  );

  it("never reads the stored code block wrap preference on the server", () => {
    const getItem = vi.fn(() => "true");

    vi.stubGlobal("localStorage", { getItem, setItem: vi.fn() });

    const body = renderBody(hostProps(doc(CODE_BLOCK)));

    expect(body).toContain('class="code-block-body"');
    expect(body).not.toContain("code-block-wrapped");
    expect(getItem).not.toHaveBeenCalled();
  });
});

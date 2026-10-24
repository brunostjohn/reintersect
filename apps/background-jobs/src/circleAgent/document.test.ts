import type { JSONContent } from "@tiptap/core";
import type { CircleAgentReplyDocumentOptions } from "./document.ts";
import type { ReplyActionEntry } from "./replyTypes.ts";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { TiptapDocumentValidationSchema } from "@reintersect/tiptap/isomorphic/validators";
import { MAX_MARKDOWN_CHARS } from "@reintersect/tiptap/server";
import { Effect, Either, Layer, Option, Schema } from "effect";
import { OUT_OF_TIME_LINE } from "./copy.ts";
import { agentReplyDocument } from "./document.ts";
import { ReplyFooterEntry } from "./replyTypes.ts";

const member = { id: "member_1", name: "Maya" };
const circle = { id: "circle_1", name: "Billing" };
const conversationUrl = "https://app.reintersect.com/circles/acme/conversation/post_1";
const decisionUrl = `${conversationUrl}#decision-dec_1`;
const runBlock = { kind: "run", id: "conversation_1" } as const;
const decisionBlock = { kind: "decision", id: "decision_run_1" } as const;

const text = (value: string, marks?: JSONContent["marks"]) =>
  marks === undefined ? { type: "text", text: value } : { type: "text", text: value, marks };

const paragraph = (...content: ReadonlyArray<JSONContent>) => ({ type: "paragraph", content });

const personMention = {
  type: "mention",
  attrs: { itemType: "person", id: "member_1", text: "Maya", emoji: null, contextLabel: null },
};

const circleMention = {
  type: "mention",
  attrs: { itemType: "circle", id: "circle_1", text: "Billing", emoji: null, contextLabel: null },
};

const action = (overrides: Partial<ReplyActionEntry>) =>
  ReplyFooterEntry.action({
    toolkitSlug: "linear",
    state: "succeeded",
    targetUrl: null,
    targetRef: null,
    failureCategory: null,
    member,
    ...overrides,
  });

const unusedPrisma = Layer.succeed(PrismaService, {} as never);

const build = (options: Partial<CircleAgentReplyDocumentOptions>) =>
  agentReplyDocument({
    markdown: Option.none(),
    block: Option.none(),
    footer: [],
    ...options,
  }).pipe(
    Effect.provide(unusedPrisma),
    Effect.tap((document) =>
      Effect.sync(() =>
        expect(
          Either.isRight(
            Schema.decodeUnknownEither(TiptapDocumentValidationSchema)({
              type: "comments",
              document,
            }),
          ),
        ).toBe(true),
      ),
    ),
  );

describe("agentReplyDocument answers", () => {
  it.effect("converts a plain answer", () =>
    Effect.gen(function* () {
      const document = yield* build({ markdown: Option.some("You agreed to ship on **Friday**.") });

      expect(document).toEqual({
        type: "doc",
        content: [
          paragraph(text("You agreed to ship on "), text("Friday", [{ type: "bold" }]), text(".")),
        ],
      });
    }),
  );

  it.effect("turns Reintersect permalinks into reference chips and keeps other links", () =>
    Effect.gen(function* () {
      const document = yield* build({
        markdown: Option.some(
          `Theo owns the [rollback plan](${conversationUrl}), see [the runbook](https://example.com/runbook).\n\nDecided here: ${decisionUrl}`,
        ),
      });

      expect(document.content).toEqual([
        paragraph(
          text("Theo owns the "),
          {
            type: "externalReference",
            attrs: {
              provider: "reintersect",
              identifier: "post:post_1",
              url: conversationUrl,
              title: null,
            },
          },
          text(", see "),
          text("the runbook", [{ type: "link", attrs: { href: "https://example.com/runbook" } }]),
          text("."),
        ),
        paragraph(text("Decided here: "), {
          type: "externalReference",
          attrs: {
            provider: "reintersect",
            identifier: "decision:dec_1",
            url: decisionUrl,
            title: null,
          },
        }),
      ]);
    }),
  );

  it.effect("merges a styled permalink into one chip", () =>
    Effect.gen(function* () {
      const document = yield* build({
        markdown: Option.some(`Read [the **plan**](${conversationUrl})`),
      });

      expect(document.content?.[0]?.content).toEqual([
        text("Read "),
        {
          type: "externalReference",
          attrs: {
            provider: "reintersect",
            identifier: "post:post_1",
            url: conversationUrl,
            title: null,
          },
        },
      ]);
    }),
  );

  it.effect("falls back to plain text when the markdown can't be converted", () =>
    Effect.gen(function* () {
      const markdown = `${"a".repeat(MAX_MARKDOWN_CHARS)}\n**b**`;
      const document = yield* build({ markdown: Option.some(markdown) });

      expect(document.content).toEqual([
        paragraph(text("a".repeat(MAX_MARKDOWN_CHARS)), { type: "hardBreak" }, text("**b**")),
      ]);
    }),
  );
});

const room = {
  usableEmoji: [{ id: "emoji_1", name: "shipit", aliases: ["ship"], meaning: "we shipped" }],
  roster: [
    { memberId: "member_1", name: "Maya" },
    { memberId: "member_2", name: "Theo Park" },
    { memberId: "member_3", name: "Ray" },
    { memberId: "member_4", name: "Ana" },
    { memberId: "member_5", name: "Lu" },
  ],
  askerMemberId: "member_1",
};

const mentionOf = (id: string, name: string) => ({
  type: "mention",
  attrs: { itemType: "person", id, text: name, emoji: null, contextLabel: null },
});

describe("agentReplyDocument room", () => {
  it.effect("renders usable custom emoji, aliases and standard shortcodes", () =>
    Effect.gen(function* () {
      const document = yield* build({
        markdown: Option.some("Done :shipit: and :ship: :tada: `:shipit:`"),
        room,
      });

      expect(document.content?.[0]?.content).toEqual([
        text("Done "),
        { type: "customEmoji", attrs: expect.objectContaining({ id: "emoji_1", name: "shipit" }) },
        text(" and "),
        { type: "customEmoji", attrs: expect.objectContaining({ id: "emoji_1", name: "shipit" }) },
        text(" "),
        { type: "emoji", attrs: { name: "tada" } },
        text(" "),
        text(":shipit:", [{ type: "code" }]),
      ]);
    }),
  );

  it.effect("turns roster mention tags and exact names into mentions, never the asker", () =>
    Effect.gen(function* () {
      const document = yield* build({
        markdown: Option.some(
          'Looping in <Mention type="person" id="member_2" label="Theo Park" /> and @Ray, thanks <Mention type="person" id="member_1" />. Ask <Mention type="person" id="stranger" label="Zed" />.',
        ),
        room,
      });

      expect(document.content?.[0]?.content).toEqual([
        text("Looping in "),
        mentionOf("member_2", "Theo Park"),
        text(" and "),
        mentionOf("member_3", "Ray"),
        text(", thanks Maya. Ask Zed."),
      ]);
    }),
  );

  it.effect("keeps a name the model used as a mention id, but never an unknown member id", () =>
    Effect.gen(function* () {
      const document = yield* build({
        markdown: Option.some(
          'Assigned to <Mention type="person" id="Omar Haddad" /> and <Mention type="person" id="cl9vbhxzq0000qwertyuiopas" />.',
        ),
        room,
      });

      expect(document.content?.[0]?.content).toEqual([text("Assigned to Omar Haddad and .")]);
    }),
  );

  it.effect("mentions at most three people and leaves the rest as names", () =>
    Effect.gen(function* () {
      const document = yield* build({
        markdown: Option.some("@Theo Park @Ray @Ana @Lu"),
        room,
      });

      expect(document.content?.[0]?.content).toEqual([
        mentionOf("member_2", "Theo Park"),
        text(" "),
        mentionOf("member_3", "Ray"),
        text(" "),
        mentionOf("member_4", "Ana"),
        text(" "),
        text("Lu"),
      ]);
    }),
  );

  it.effect("scrubs dashes from prose but not from code or links", () =>
    Effect.gen(function* () {
      const document = yield* build({
        markdown: Option.some(
          "Ship Friday \u2014 Theo owns it. Run `a \u2014 b` and read [x \u2014 y](https://example.com/a--b).",
        ),
        room,
      });

      expect(document.content?.[0]?.content).toEqual([
        text("Ship Friday, Theo owns it. Run "),
        text("a \u2014 b", [{ type: "code" }]),
        text(" and read "),
        text("x, y", [{ type: "link", attrs: { href: "https://example.com/a--b" } }]),
        text("."),
      ]);
    }),
  );
});

describe("agentReplyDocument blocks", () => {
  it.effect("puts a run acknowledgement before the run block", () =>
    Effect.gen(function* () {
      const document = yield* build({
        markdown: Option.some("Starting a run to draft the timeline."),
        block: Option.some(runBlock),
      });

      expect(document.content).toEqual([
        paragraph(text("Starting a run to draft the timeline.")),
        { type: "agentBlock", attrs: runBlock },
      ]);
    }),
  );

  it.effect("makes a decision acknowledgement the block alone", () =>
    Effect.gen(function* () {
      const document = yield* build({ block: Option.some(decisionBlock) });

      expect(document).toEqual({
        type: "doc",
        content: [{ type: "agentBlock", attrs: decisionBlock }],
      });
    }),
  );

  it.effect("fails on a reply with no content", () =>
    Effect.gen(function* () {
      const error = yield* Effect.flip(build({ markdown: Option.some("  \n ") }));

      expect(error._tag).toBe("EmptyAgentReplyError");
    }),
  );
});

describe("agentReplyDocument footer", () => {
  it.effect("shows a created Linear issue as one reference block", () =>
    Effect.gen(function* () {
      const document = yield* build({
        footer: [
          action({
            targetUrl: "https://linear.app/acme/issue/ENG-42/fix-login",
            targetRef: "ENG-42",
          }),
        ],
      });

      expect(document.content).toHaveLength(1);
      expect(document.content?.[0]).toMatchObject({
        type: "referenceBlock",
        attrs: { provider: "linear", identifier: "ENG-42", title: "ENG-42" },
      });
    }),
  );

  it.effect("titles a created item with its URL when it has no reference", () =>
    Effect.gen(function* () {
      const document = yield* build({
        footer: [
          action({ toolkitSlug: "github", targetUrl: "https://github.com/acme/repo/pull/123" }),
        ],
      });
      const [block] = document.content ?? [];

      expect(block).toMatchObject({
        type: "referenceBlock",
        attrs: { provider: "github", identifier: "acme/repo#123" },
      });
      expect(block?.attrs?.title).toBe(block?.attrs?.url);
    }),
  );

  it.effect("links any other created item after the line", () =>
    Effect.gen(function* () {
      const document = yield* build({
        footer: [
          action({
            toolkitSlug: "notion",
            targetUrl: "https://www.notion.so/acme/launch-plan",
            targetRef: "Launch plan",
          }),
          action({ toolkitSlug: "slack", targetUrl: "https://acme.slack.com/archives/C1/p1" }),
          action({ toolkitSlug: "gmail" }),
        ],
      });

      expect(document.content).toEqual([
        paragraph(
          text("Made a change in Notion."),
          text(" "),
          text("Launch plan", [
            { type: "link", attrs: { href: "https://www.notion.so/acme/launch-plan" } },
          ]),
        ),
        paragraph(
          text("Made a change in Slack."),
          text(" "),
          text("https://acme.slack.com/archives/C1/p1", [
            { type: "link", attrs: { href: "https://acme.slack.com/archives/C1/p1" } },
          ]),
        ),
        paragraph(text("Made a change in Gmail.")),
      ]);
    }),
  );

  it.effect("explains failed and unfinished actions", () =>
    Effect.gen(function* () {
      const document = yield* build({
        footer: [
          action({ state: "failed", failureCategory: "not_connected" }),
          action({ state: "failed", failureCategory: "rejected", toolkitSlug: "github" }),
          action({ state: "unknown", toolkitSlug: null }),
        ],
      });

      expect(document.content).toEqual([
        paragraph(
          text("Couldn't make the change because "),
          personMention,
          text(" hasn't connected Linear."),
        ),
        paragraph(text("Couldn't make the change because GitHub rejected it.")),
        paragraph(
          text("A change in the app may not have finished. Check the app before asking again."),
        ),
      ]);
    }),
  );

  it.effect("quotes a remembered fact and states a forgotten one without it", () =>
    Effect.gen(function* () {
      const document = yield* build({
        footer: [
          ReplyFooterEntry.remembered({ circle, fact: "Releases ship on Fridays." }),
          ReplyFooterEntry.forgot({ circle, fact: null }),
          ReplyFooterEntry.memoryChangeFailed({ kind: "forget" }),
        ],
      });

      expect(document.content).toEqual([
        paragraph(text("Remembered for everyone in "), circleMention, text(":")),
        { type: "blockquote", content: [paragraph(text("Releases ship on Fridays."))] },
        paragraph(text("Forgot this for everyone in "), circleMention, text(".")),
        paragraph(text("Couldn't find anything matching that to forget.")),
      ]);
    }),
  );

  it.effect("orders the answer, then the footer, then the block", () =>
    Effect.gen(function* () {
      const document = yield* build({
        markdown: Option.some("Here's where it got to."),
        footer: [
          ReplyFooterEntry.line({ text: OUT_OF_TIME_LINE }),
          action({ state: "failed", failureCategory: "timeout" }),
        ],
        block: Option.some(runBlock),
      });

      expect(document.content).toEqual([
        paragraph(text("Here's where it got to.")),
        paragraph(text(OUT_OF_TIME_LINE)),
        paragraph(text("Couldn't make the change because Linear took too long.")),
        { type: "agentBlock", attrs: runBlock },
      ]);
    }),
  );
});

const appBlock = {
  blockId: "block_1",
  appId: "app_1",
  blockType: "go-no-go",
  title: "Ship web?",
  summary: "Ship web?",
};

describe("agentReplyDocument fallback", () => {
  it.effect("keeps the footer and every block when the rich document fails validation", () =>
    Effect.gen(function* () {
      const document = yield* build({
        markdown: Option.some("Shipped :broken:"),
        room: {
          usableEmoji: [{ id: "", name: "broken", aliases: [], meaning: null }],
          roster: [],
          askerMemberId: "member_1",
        },
        footer: [
          ReplyFooterEntry.line({ text: OUT_OF_TIME_LINE }),
          ReplyFooterEntry.integrationBlock({ attrs: appBlock }),
        ],
        block: Option.some(runBlock),
      });

      expect(document.content).toEqual([
        paragraph(text("Shipped")),
        paragraph(text(OUT_OF_TIME_LINE)),
        { type: "integrationBlock", attrs: appBlock },
        { type: "agentBlock", attrs: runBlock },
      ]);
    }),
  );
});

describe("agentReplyDocument visual tags without an audience", () => {
  it.effect("keeps cards as links, drops quotes and writes blocks as text", () =>
    Effect.gen(function* () {
      const document = yield* build({
        markdown: Option.some(
          `Here it is.\n\n<Card href="${conversationUrl}" />\n\n<Quote message="reply_1" />\n\n<Facts summary="Facts"><Fact label="Owner">Theo</Fact></Facts>`,
        ),
        room,
      });

      expect(document.content).toEqual([
        paragraph(text("Here it is.")),
        paragraph({
          type: "externalReference",
          attrs: {
            provider: "reintersect",
            identifier: "post:post_1",
            url: conversationUrl,
            title: null,
          },
        }),
        paragraph(text("Owner: Theo")),
      ]);
    }),
  );
});

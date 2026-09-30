import { Option } from "effect";
import { describe, expect, it } from "vitest";
import { quoteNode } from "#isomorphic/quote/attrs.ts";
import { makeCallQuoteNode } from "#isomorphic/quote/call.ts";
import { makeCallSummaryQuoteNode } from "#isomorphic/quote/callSummary.ts";
import {
  type CallClip,
  type CallClipIdentity,
  callClipFallbackContent,
  callClipHref,
  callClipLines,
  callClipQuoteNode,
  callClipRichContent,
  decodeCallClip,
  encodeCallClip,
} from "./index";

const APP = "https://app.reintersect.com";

const RECAP = `${APP}/circles/eng/conversation/post_1/call/call_1/summary`;

const TOKEN = "N01MfVlgN4haVNtZwBffueq9_ERHNfz5iSJj7NRlVU6";

const SHARE = `https://shared.reintersect.com/call/${TOKEN}`;

const transcript: CallClip = {
  source: { _tag: "app", url: RECAP },
  title: "Pricing with Northwind",
  body: {
    _tag: "transcript",
    fromSeq: 4,
    toSeq: 5,
    startMs: 872_000,
    spokenAt: 1_790_000_872_000,
    turns: [
      { name: "Bruno St John", text: "No launch before the audit." },
      { name: "Fabia", text: "Agreed." },
    ],
  },
  text: "Bruno St John 14:32\nNo launch before the audit.\nFabia\nAgreed.",
};

const chat: CallClip = {
  source: { _tag: "share", url: SHARE },
  title: "Pricing with Northwind",
  body: {
    _tag: "chat",
    messageId: "msg_1",
    authorName: "Fabia",
    sentAt: 1_790_000_900_000,
    anchor: { exact: "the deck\nis ready", prefix: "", suffix: "", start: 4 },
  },
  text: "the deckis ready",
};

const plain: CallClip = {
  source: { _tag: "app", url: RECAP },
  title: "Pricing with Northwind",
  body: { _tag: "text", anchor: null },
  text: "Northwind quoted $18 per seat.\n\nThey want SOC 2 first.",
};

const summary: CallClip = {
  source: { _tag: "app", url: RECAP },
  title: "Pricing with Northwind",
  body: {
    _tag: "summary",
    target: { _tag: "item", topic: 1, item: 2 },
    lines: ["Northwind quoted $18 per seat.", "They want SOC 2 first."],
  },
  text: "Northwind quoted $18 per seat.\nThey want SOC 2 first.",
};

const identity: CallClipIdentity = {
  origin: APP,
  callId: "call_1",
  postId: "post_1",
  teamSlug: "eng",
  title: "Pricing with Northwind",
  timelineOriginMs: 1_790_000_000_000,
};

const everything = { quote: true, blockquote: true, externalReference: true, link: true };

describe("call clip schema", () => {
  it("round trips through its JSON form", () => {
    expect(decodeCallClip(encodeCallClip(transcript))).toStrictEqual(Option.some(transcript));
    expect(decodeCallClip(encodeCallClip(chat))).toStrictEqual(Option.some(chat));
    expect(decodeCallClip(encodeCallClip(summary))).toStrictEqual(Option.some(summary));
  });

  it("refuses a clip whose source is not a call or a share link, or spans too many segments", () => {
    const decode = (clip: unknown) => decodeCallClip(JSON.stringify(clip));

    expect(decode({ ...plain, source: { _tag: "app", url: `${APP}/circles/eng` } })).toStrictEqual(
      Option.none(),
    );
    expect(
      decode({
        ...plain,
        source: { _tag: "share", url: `https://shared.reintersect.com/rsvp/${TOKEN}` },
      }),
    ).toStrictEqual(Option.none());
    expect(decode({ ...transcript, body: { ...transcript.body, toSeq: 70 } })).toStrictEqual(
      Option.none(),
    );
    expect(decodeCallClip("not json")).toStrictEqual(Option.none());
  });

  it("refuses a summary clip without a readable target or with no words", () => {
    const decode = (body: unknown) => decodeCallClip(JSON.stringify({ ...summary, body }));

    expect(decode({ ...summary.body, target: { _tag: "item", topic: 1 } })).toStrictEqual(
      Option.none(),
    );
    expect(decode({ ...summary.body, lines: [] })).toStrictEqual(Option.none());
    expect(decode({ ...summary.body, lines: [" "] })).toStrictEqual(Option.none());
  });
});

describe("callClipHref", () => {
  it("anchors an app recap at the first quoted segment and keeps a share link bare", () => {
    expect(callClipHref(transcript)).toBe(`${RECAP}?segment=4`);
    expect(callClipHref(chat)).toBe(SHARE);
    expect(callClipHref({ ...chat, source: { _tag: "share", url: `${SHARE}?segment=3#x` } })).toBe(
      SHARE,
    );
    expect(callClipHref(plain)).toBe(RECAP);
    expect(
      callClipHref({ ...plain, body: { _tag: "text", anchor: { kind: "segment", seq: 9 } } }),
    ).toBe(`${RECAP}?segment=9`);
  });

  it("anchors a summary clip at the quoted item", () => {
    expect(callClipHref(summary)).toBe(`${RECAP}?item=item%3A1.2`);
    expect(
      callClipHref({
        ...plain,
        body: { _tag: "text", anchor: { kind: "summary", target: { _tag: "debriefLede" } } },
      }),
    ).toBe(`${RECAP}?item=lede`);
  });
});

describe("callClipLines", () => {
  it("names each speaker of a transcript clip and keeps the text of the rest", () => {
    expect(callClipLines(transcript)).toStrictEqual([
      "Bruno St John: No launch before the audit.",
      "Fabia: Agreed.",
    ]);
    expect(callClipLines(chat)).toStrictEqual(["the deck", "is ready"]);
    expect(callClipLines(plain)).toStrictEqual([
      "Northwind quoted $18 per seat.",
      "They want SOC 2 first.",
    ]);
    expect(callClipLines(summary)).toStrictEqual([
      "Northwind quoted $18 per seat.",
      "They want SOC 2 first.",
    ]);
  });
});

describe("callClipFallbackContent", () => {
  it("quotes the words and links to the anchored recap", () => {
    expect(callClipFallbackContent({ clip: transcript, support: everything })).toStrictEqual([
      {
        type: "blockquote",
        content: [
          {
            type: "paragraph",
            content: [{ type: "text", text: "Bruno St John: No launch before the audit." }],
          },
          { type: "paragraph", content: [{ type: "text", text: "Fabia: Agreed." }] },
        ],
      },
      {
        type: "paragraph",
        content: [
          {
            type: "text",
            text: "Pricing with Northwind",
            marks: [{ type: "link", attrs: { href: `${RECAP}?segment=4` } }],
          },
        ],
      },
    ]);
  });

  it("writes plain paragraphs and a bare address where there is no blockquote or link", () => {
    const content = callClipFallbackContent({
      clip: plain,
      support: { ...everything, blockquote: false, link: false },
    });

    expect(content[0]).toStrictEqual({
      type: "paragraph",
      content: [{ type: "text", text: "Northwind quoted $18 per seat." }],
    });
    expect(content.at(-1)).toStrictEqual({
      type: "paragraph",
      content: [{ type: "text", text: RECAP }],
    });
  });
});

describe("callClipRichContent", () => {
  it("turns a transcript clip into a validated call quote", () => {
    expect(callClipRichContent({ clip: transcript, identity, support: everything })).toStrictEqual(
      Option.some([
        makeCallQuoteNode({
          source: {
            kind: "call",
            id: "call_1",
            postId: "post_1",
            fromSeq: 4,
            toSeq: 5,
            startMs: 872_000,
            spokenAt: 1_790_000_872_000,
          },
          turns: [
            { name: "Bruno St John", text: "No launch before the audit." },
            { name: "Fabia", text: "Agreed." },
          ],
        }),
      ]),
    );
  });

  it("reads when a share page's transcript clip was spoken from the call's timeline", () => {
    const shared: CallClip = {
      ...transcript,
      source: { _tag: "share", url: SHARE },
      body: { ...transcript.body, spokenAt: null } as CallClip["body"],
    };
    const [quote] = Option.getOrThrow(
      callClipRichContent({ clip: shared, identity, support: everything }),
    );

    expect(quote?.attrs?.source).toMatchObject({ spokenAt: 1_790_000_872_000 });
  });

  it("still quotes a transcript clip whose call has no timeline, leaving it undated", () => {
    const undated: CallClip = {
      ...transcript,
      body: { ...transcript.body, spokenAt: null } as CallClip["body"],
    };
    const [quote] = Option.getOrThrow(
      callClipRichContent({
        clip: undated,
        identity: { ...identity, timelineOriginMs: null },
        support: everything,
      }),
    );

    expect(quote?.type).toBe("quote");
    expect(quote?.attrs?.source).toMatchObject({ kind: "call", spokenAt: null });
  });

  it("turns a chat clip into a call message quote", () => {
    expect(callClipRichContent({ clip: chat, identity, support: everything })).toStrictEqual(
      Option.some([
        quoteNode({
          source: {
            kind: "callMessage",
            id: "msg_1",
            callId: "call_1",
            postId: "post_1",
            teamSlug: "eng",
            authorName: "Fabia",
            sentAt: 1_790_000_900_000,
          },
          anchor: { exact: "the deck\nis ready", prefix: "", suffix: "", start: 4 },
          content: [
            { type: "paragraph", content: [{ type: "text", text: "the deck" }] },
            { type: "paragraph", content: [{ type: "text", text: "is ready" }] },
          ],
        }),
      ]),
    );
  });

  it("turns a summary clip into a call summary quote", () => {
    expect(callClipRichContent({ clip: summary, identity, support: everything })).toStrictEqual(
      Option.some([
        makeCallSummaryQuoteNode({
          source: {
            kind: "callSummary",
            id: "call_1",
            postId: "post_1",
            teamSlug: "eng",
            target: { _tag: "item", topic: 1, item: 2 },
          },
          lines: ["Northwind quoted $18 per seat.", "They want SOC 2 first."],
        }),
      ]),
    );
  });

  it("quotes text that belongs to no target beside a call chip, never as a quote", () => {
    const content = Option.getOrThrow(
      callClipRichContent({ clip: plain, identity, support: everything }),
    );

    expect(callClipQuoteNode({ clip: plain, identity })).toStrictEqual(Option.none());
    expect(content.map(({ type }) => type)).toStrictEqual(["blockquote", "paragraph"]);
    expect(content[1]?.content?.[0]).toStrictEqual({
      type: "externalReference",
      attrs: {
        provider: "reintersect",
        identifier: "call:call_1",
        url: RECAP,
        title: "Pricing with Northwind",
      },
    });
  });

  it("uses a chip anchored to the moment where the composer has no quotes", () => {
    const content = Option.getOrThrow(
      callClipRichContent({ clip: transcript, identity, support: { ...everything, quote: false } }),
    );

    expect(content[1]?.content?.[0]?.attrs?.url).toBe(`${RECAP}?segment=4`);
  });

  it("anchors the chip of a summary clip at its item where the composer has no quotes", () => {
    const content = Option.getOrThrow(
      callClipRichContent({ clip: summary, identity, support: { ...everything, quote: false } }),
    );

    expect(content.map(({ type }) => type)).toStrictEqual(["blockquote", "paragraph"]);
    expect(content[1]?.content?.[0]?.attrs?.url).toBe(`${RECAP}?item=item%3A1.2`);
  });

  it("offers nothing richer where the composer has neither quotes nor chips", () => {
    expect(
      callClipRichContent({
        clip: plain,
        identity,
        support: { quote: false, blockquote: true, externalReference: false, link: true },
      }),
    ).toStrictEqual(Option.none());
  });
});

import { Either, Option } from "effect";
import { describe, expect, it } from "vitest";
import { paragraphNode, textNode, textParagraphNode } from "../contentBuilders";
import {
  decodeQuoteAttrs,
  quoteCaption,
  quoteNode,
  quoteSourceHash,
  quoteSourceLabel,
} from "./attrs";
import { callQuoteTurns, isCallQuoteNode, makeCallQuoteNode } from "./call";
import { getQuoteSources } from "./content";

const source = {
  kind: "call",
  id: "call-1",
  postId: "post-1",
  fromSeq: 4,
  toSeq: 6,
  startMs: 872_000,
  spokenAt: 1_790_000_872_000,
} as const;

const turns = [
  { name: "Bruno St John", text: "So we agree, no launch before the audit." },
  { name: "Fabia", text: "Agreed. I'll book the auditor this week." },
] as const;

const bold = (text: string) => textNode(text, [{ type: "bold" }]);

describe("makeCallQuoteNode", () => {
  it("writes one paragraph per turn with the speaker in bold", () => {
    expect(makeCallQuoteNode({ source, turns })).toEqual(
      quoteNode({
        source,
        anchor: {
          exact:
            "So we agree, no launch before the audit. Agreed. I'll book the auditor this week.",
          prefix: "",
          suffix: "",
          start: 0,
        },
        content: [
          paragraphNode([
            bold("Bruno St John"),
            textNode(": So we agree, no launch before the audit."),
          ]),
          paragraphNode([bold("Fabia"), textNode(": Agreed. I'll book the auditor this week.")]),
        ],
      }),
    );
  });

  it("builds attributes that decode as a call quote", () => {
    const node = makeCallQuoteNode({ source, turns });

    expect(Either.getOrNull(decodeQuoteAttrs(node.attrs))?.source).toEqual(source);
  });

  it("decodes a quote of a 1:1 call, which has no conversation", () => {
    const pairSource = { ...source, postId: null };
    const node = makeCallQuoteNode({ source: pairSource, turns });

    expect(Either.getOrNull(decodeQuoteAttrs(node.attrs))?.source).toStrictEqual(pairSource);
  });

  it("still decodes a stored quote that names a conversation to the same value", () => {
    const stored = {
      source: {
        kind: "call",
        id: "call-1",
        postId: "post-1",
        fromSeq: 4,
        toSeq: 6,
        startMs: 872_000,
        spokenAt: 1_790_000_872_000,
      },
      anchor: { exact: "no launch before the audit", prefix: "", suffix: "", start: 0 },
    };

    expect(Either.getOrNull(decodeQuoteAttrs(stored))).toStrictEqual(stored);
  });

  it("refuses a call quote whose conversation is an empty string", () => {
    const node = makeCallQuoteNode({ source, turns });

    expect(
      Either.isLeft(decodeQuoteAttrs({ ...node.attrs, source: { ...source, postId: "" } })),
    ).toBe(true);
  });

  it("clips the anchor to the longest text an anchor may hold", () => {
    const node = makeCallQuoteNode({ source, turns: [{ name: "Grace", text: "a".repeat(2500) }] });

    expect(Either.isRight(decodeQuoteAttrs(node.attrs))).toBe(true);
  });
});

describe("callQuoteTurns", () => {
  it("reads the turns back from a node it built", () => {
    expect(callQuoteTurns(makeCallQuoteNode({ source, turns }))).toEqual(Option.some(turns));
  });

  it("joins split text and trims around the words", () => {
    const quote = quoteNode({
      source,
      anchor: { exact: "Ship", prefix: "", suffix: "", start: 0 },
      content: [paragraphNode([bold(" Grace "), textNode(":  Ship "), textNode("it now ")])],
    });

    expect(callQuoteTurns(quote)).toEqual(Option.some([{ name: "Grace", text: "Ship it now" }]));
  });

  it("refuses paragraphs that are not a bold name followed by plain words", () => {
    const anchor = { exact: "Ship", prefix: "", suffix: "", start: 0 };
    const refused = [
      [textParagraphNode("Grace: Ship it")],
      [paragraphNode([bold("Grace"), textNode(" Ship it")])],
      [paragraphNode([bold("Grace"), textNode(": ")])],
      [paragraphNode([bold("Grace"), textNode(": Ship"), bold("it")])],
      [
        paragraphNode([
          textNode("Grace", [{ type: "bold" }, { type: "italic" }]),
          textNode(": Hi"),
        ]),
      ],
      [paragraphNode([bold("Grace"), textNode(": Ship it"), { type: "mention", attrs: {} }])],
      [{ type: "heading", content: [bold("Grace"), textNode(": Ship it")] }],
      [paragraphNode([bold("Grace"), textNode(": Ship it")]), paragraphNode()],
      [],
    ];

    for (const content of refused) {
      expect(callQuoteTurns(quoteNode({ source, anchor, content }))).toEqual(Option.none());
    }
  });
});

describe("call quote source", () => {
  it("hands out no page-relative link, since only a member's view can resolve the recap", () => {
    expect(quoteSourceHash(source)).toBeUndefined();
  });

  it("labels the link and captions the quote with the call time", () => {
    const { attrs } = makeCallQuoteNode({ source, turns });

    expect(quoteSourceLabel(source)).toBe("Open this moment in the call transcript");
    expect(quoteCaption(attrs)).toBe("Quoting the call at 14:32:");
  });

  it("refuses a segment range that runs backwards or spans more than 60 segments", () => {
    const anchor = { exact: "Ship", prefix: "", suffix: "", start: 0 };

    expect(Either.isLeft(decodeQuoteAttrs({ source: { ...source, toSeq: 3 }, anchor }))).toBe(true);
    expect(Either.isLeft(decodeQuoteAttrs({ source: { ...source, toSeq: 65 }, anchor }))).toBe(
      true,
    );
    expect(Either.isRight(decodeQuoteAttrs({ source: { ...source, toSeq: 64 }, anchor }))).toBe(
      true,
    );
    expect(Either.isLeft(decodeQuoteAttrs({ source: { ...source, spokenAt: 0 }, anchor }))).toBe(
      true,
    );
  });

  it("accepts a quote whose call has no timeline to date it", () => {
    const anchor = { exact: "Ship", prefix: "", suffix: "", start: 0 };
    const undated = { ...source, spokenAt: null };

    expect(Either.getOrNull(decodeQuoteAttrs({ source: undated, anchor }))?.source).toEqual(
      undated,
    );
    expect(quoteCaption(makeCallQuoteNode({ source: undated, turns }).attrs)).toBe(
      "Quoting the call at 14:32:",
    );
  });

  it("is collected with the other quote sources", () => {
    const document = { type: "doc", content: [makeCallQuoteNode({ source, turns })] };

    expect(getQuoteSources(document)).toEqual([source]);
  });
});

describe("isCallQuoteNode", () => {
  it("recognises a call quote and nothing else", () => {
    const anchor = { exact: "Ship", prefix: "", suffix: "", start: 0 };

    expect(isCallQuoteNode(makeCallQuoteNode({ source, turns }))).toBe(true);
    expect(
      isCallQuoteNode(
        quoteNode({
          source: { kind: "reply", id: "reply-1" },
          anchor,
          content: [textParagraphNode("Ship")],
        }),
      ),
    ).toBe(false);
    expect(isCallQuoteNode(textParagraphNode("Ship"))).toBe(false);
  });
});

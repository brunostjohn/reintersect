import type {
  RecapChatMessage,
  RecapClipCall,
  RecapCopyOptions,
  RecapTranscriptSegment,
} from "./types";
import { CALL_CLIP_ATTRIBUTE, decodeCallClip } from "@reintersect/tiptap/isomorphic";
import { Option } from "effect";
import { afterEach, describe, expect, it } from "vitest";
import { recapClipsOfRange } from "./recapClip";
import { recapCopy } from "./recapCopy";

const RECAP = "https://app.reintersect.com/circles/eng/conversation/post_1/call/call_1/summary";

const SHARE = "https://shared.reintersect.com/call/N01MfVlgN4haVNtZwBffueq9_ERHNfz5iSJj7NRlVU6";

const ORIGIN_MS = Date.UTC(2026, 8, 22, 15, 0);

const segment = (seq: number, participantId: string, text: string): RecapTranscriptSegment => ({
  id: `seg-${seq}`,
  seq,
  participantId,
  startMs: seq * 6000,
  endMs: seq * 6000 + 5000,
  text,
});

const SEGMENTS = [
  segment(0, "ada", "Thanks for making time. The goal is to pick a launch date."),
  segment(1, "ada", "Retries are the one thing I'm still worried about."),
  segment(2, "sam", "I can add telemetry this week."),
];

const MESSAGE: RecapChatMessage = {
  id: "msg_1",
  participantId: "fabia",
  name: "Fabia Ruiz",
  body: {
    type: "doc",
    content: [
      {
        type: "paragraph",
        content: [
          { type: "text", text: "The deck is ready, " },
          { type: "text", text: "see", marks: [{ type: "bold" }] },
          { type: "text", text: " page two." },
        ],
      },
    ],
  },
  text: "The deck is ready, see page two.",
  createdAt: ORIGIN_MS + 90_000,
  reactions: [],
};

const SHARE_CALL: RecapClipCall = {
  source: { _tag: "share", url: SHARE },
  title: "Pricing",
  timelineOriginMs: null,
};

const options = (overrides: Partial<RecapCopyOptions> = {}): RecapCopyOptions => ({
  call: { source: { _tag: "app", url: RECAP }, title: " Pricing ", timelineOriginMs: ORIGIN_MS },
  segments: SEGMENTS,
  speakers: new Map([
    ["ada", { name: "Ada Lovelace" }],
    ["sam", { name: "Sam Okafor" }],
  ]),
  message: (id) => (id === MESSAGE.id ? MESSAGE : undefined),
  ...overrides,
});

const render = () => {
  const root = document.createElement("div");

  root.innerHTML = [
    '<section id="plain"><p>Northwind quoted $18 per seat.</p></section>',
    '<article id="summary">',
    '<p data-recap-target="overview" data-recap-text>The team picked Thursday.',
    '<span data-recap-text-skip><span class="cite">0:52</span></span></p>',
    '<ul><li data-recap-target="item:0.1"><p data-recap-text>Launch the importer on Thursday.</p>',
    '<div class="meta">Ada Lovelace agreed</div></li>',
    '<li data-recap-target="item:1.0"><p><span class="muted"><span data-recap-text>Seats</span>:</span> ',
    "<span data-recap-text>$18 per seat</span></p></li></ul>",
    '<ul><li data-recap-target="next:2"><p data-recap-text>Send the partner brief.</p>',
    '<div class="meta">Priya, due Friday</div></li></ul>',
    "</article>",
    '<div data-recap-scroller="transcript">',
    '<div data-turn><p class="head">Ada Lovelace 0:00</p>',
    `<p data-seg="0">${SEGMENTS[0]?.text}</p></div>`,
    `<div><p data-seg="1">${SEGMENTS[1]?.text}</p></div>`,
    '<div data-turn><p class="head">Sam Okafor 0:12</p>',
    `<p data-seg="2">${SEGMENTS[2]?.text}</p></div>`,
    "</div>",
    '<div data-recap-scroller="chat"><div data-recap-message="msg_1">',
    '<p class="head">Fabia Ruiz</p>',
    "<div data-recap-message-body><p>The deck is ready, <strong>see</strong> page two.</p></div>",
    "</div></div>",
  ].join("");
  document.body.append(root);
  return root;
};

const elementIn = (root: Element, selector: string) => {
  const element = root.querySelector(selector);

  if (!element) throw new Error(`${selector} is not rendered`);
  return element;
};

const textIn = (root: Element, selector: string) => {
  const node = elementIn(root, selector).firstChild;

  if (!node) throw new Error(`${selector} has no text`);
  return node;
};

const select = (from: [Node, number], to: [Node, number]) => {
  const range = document.createRange();

  range.setStart(...from);
  range.setEnd(...to);
  document.getSelection()?.removeAllRanges();
  document.getSelection()?.addRange(range);
  return range;
};

const clipsOf = (range: Range, overrides?: Partial<RecapCopyOptions>) =>
  Option.getOrThrow(
    recapClipsOfRange({ range, text: range.toString(), options: options(overrides) }),
  );

const clipOf = (range: Range, overrides?: Partial<RecapCopyOptions>) => {
  const [clip, ...rest] = clipsOf(range, overrides);

  expect(rest).toStrictEqual([]);
  return clip;
};

afterEach(() => {
  document.body.replaceChildren();
  document.getSelection()?.removeAllRanges();
});

describe("recapClipsOfRange in the transcript and chat", () => {
  it("quotes transcript words as call quote turns, dated on the call's timeline", () => {
    const root = render();
    const clip = clipOf(
      select([textIn(root, '[data-seg="1"]'), 0], [textIn(root, '[data-seg="2"]'), 5]),
    );

    expect(clip.title).toBe("Pricing");
    expect(clip.body).toStrictEqual({
      _tag: "transcript",
      fromSeq: 1,
      toSeq: 2,
      startMs: 6000,
      spokenAt: ORIGIN_MS + 6000,
      turns: [
        { name: "Ada Lovelace", text: "Retries are the one thing I'm still worried about." },
        { name: "Sam Okafor", text: "I can" },
      ],
    });
  });

  it("leaves when a share page's transcript words were spoken for the paste to work out", () => {
    const root = render();
    const clip = clipOf(
      select([textIn(root, '[data-seg="2"]'), 0], [textIn(root, '[data-seg="2"]'), 5]),
      { call: SHARE_CALL },
    );

    expect(clip.body).toMatchObject({ _tag: "transcript", spokenAt: null });
  });

  it("anchors transcript words it cannot attribute to the segment they start in", () => {
    const root = render();
    const clip = clipOf(
      select([textIn(root, '[data-seg="2"]'), 0], [textIn(root, '[data-seg="2"]'), 5]),
      { speakers: new Map() },
    );

    expect(clip.body).toStrictEqual({ _tag: "text", anchor: { kind: "segment", seq: 2 } });
  });

  it("quotes words inside one chat message with an anchor on the stored message", () => {
    const root = render();
    const words = textIn(root, "[data-recap-message-body] p");
    const clip = clipOf(select([words, 4], [words, 17]));

    expect(clip.body).toStrictEqual({
      _tag: "chat",
      messageId: "msg_1",
      authorName: "Fabia Ruiz",
      sentAt: ORIGIN_MS + 90_000,
      anchor: {
        exact: "deck is ready",
        prefix: "The ",
        suffix: ", see page two.\n",
        start: 4,
      },
    });
  });

  it("drops the author's name from a chat selection that starts in the message header", () => {
    const root = render();
    const clip = clipOf(
      select(
        [textIn(root, "[data-recap-message] .head"), 0],
        [textIn(root, "[data-recap-message-body] p"), 8],
      ),
    );

    expect(clip.body).toMatchObject({
      _tag: "chat",
      messageId: "msg_1",
      anchor: { exact: "The deck", prefix: "", start: 0 },
    });
  });
});

describe("recapClipsOfRange in the summary", () => {
  it("quotes a summary item's words, snapped to whole words, against its place in the summary", () => {
    const root = render();
    const words = textIn(root, '[data-recap-target="item:0.1"] p');

    expect(clipOf(select([words, 8], [words, 17])).body).toStrictEqual({
      _tag: "summary",
      target: { _tag: "item", topic: 0, item: 1 },
      lines: ["the importer"],
    });
  });

  it("quotes a next step by its index in the summary", () => {
    const root = render();
    const step = elementIn(root, '[data-recap-target="next:2"]');

    expect(clipOf(select([step, 0], [step, step.childNodes.length])).body).toStrictEqual({
      _tag: "summary",
      target: { _tag: "nextStep", index: 2 },
      lines: ["Send the partner brief."],
    });
  });

  it("quotes the overview without its time chips", () => {
    const root = render();
    const overview = elementIn(root, '[data-recap-target="overview"]');

    expect(
      clipOf(select([textIn(root, "#summary > p"), 0], [overview, overview.childNodes.length]))
        .body,
    ).toStrictEqual({
      _tag: "summary",
      target: { _tag: "overview" },
      lines: ["The team picked Thursday."],
    });
  });

  it("quotes a figure's label and value as their own lines", () => {
    const root = render();
    const figure = elementIn(root, '[data-recap-target="item:1.0"]');

    expect(clipOf(select([figure, 0], [figure, figure.childNodes.length])).body).toStrictEqual({
      _tag: "summary",
      target: { _tag: "item", topic: 1, item: 0 },
      lines: ["Seats", "$18 per seat"],
    });
  });

  it("quotes several summary rows as one clip that points at the first row", () => {
    const root = render();
    const clip = clipOf(
      select(
        [textIn(root, '[data-recap-target="item:0.1"] p'), 0],
        [textIn(root, '[data-recap-target="next:2"] p'), 4],
      ),
    );

    expect(clip.body).toStrictEqual({
      _tag: "summary",
      target: { _tag: "item", topic: 0, item: 1 },
      lines: ["Launch the importer on Thursday.", "Seats", "$18 per seat", "Send"],
    });
  });

  it("points a selection that starts in a row's meta line at the first row it quotes", () => {
    const root = render();
    const clip = clipOf(
      select(
        [textIn(root, '[data-recap-target="item:0.1"] .meta'), 4],
        [textIn(root, '[data-recap-target="next:2"] p'), 4],
      ),
    );

    expect(clip.body).toStrictEqual({
      _tag: "summary",
      target: { _tag: "item", topic: 1, item: 0 },
      lines: ["Seats", "$18 per seat", "Send"],
    });
  });

  it("links a summary row whose own words were not selected instead of quoting it", () => {
    const root = render();
    const meta = textIn(root, '[data-recap-target="item:0.1"] .meta');
    const clip = clipOf(select([meta, 0], [meta, 12]));

    expect(clip.body).toStrictEqual({
      _tag: "text",
      anchor: { kind: "summary", target: { _tag: "item", topic: 0, item: 1 } },
    });
    expect(clip.text).toBe("Ada Lovelace");
  });
});

describe("recapClipsOfRange across the page", () => {
  it("splits a selection from the summary into the transcript into one clip per source", () => {
    const root = render();
    const clips = clipsOf(
      select(
        [textIn(root, '[data-recap-target="next:2"] p'), 0],
        [textIn(root, '[data-seg="0"]'), 6],
      ),
    );

    expect(clips.map(({ body }) => body)).toStrictEqual([
      {
        _tag: "summary",
        target: { _tag: "nextStep", index: 2 },
        lines: ["Send the partner brief."],
      },
      {
        _tag: "transcript",
        fromSeq: 0,
        toSeq: 0,
        startMs: 0,
        spokenAt: ORIGIN_MS,
        turns: [{ name: "Ada Lovelace", text: "Thanks" }],
      },
    ]);
  });

  it("links text outside any recap row to the recap itself", () => {
    const root = render();
    const plain = textIn(root, "#plain p");
    const clip = clipOf(select([plain, 0], [plain, 9]));

    expect(clip.body).toStrictEqual({ _tag: "text", anchor: null });
    expect(clip.text).toBe("Northwind");
  });

  it("makes no clip without a call or without any words", () => {
    const root = render();
    const plain = textIn(root, "#plain p");
    const range = select([plain, 0], [plain, 9]);

    expect(
      recapClipsOfRange({ range, text: range.toString(), options: options({ call: null }) }),
    ).toStrictEqual(Option.none());
    expect(recapClipsOfRange({ range, text: "   ", options: options() })).toStrictEqual(
      Option.none(),
    );
  });
});

describe("recapCopy", () => {
  const copyEvent = () => {
    const data = new Map<string, string>();
    const event = new Event("copy", { bubbles: true, cancelable: true });

    Object.defineProperty(event, "clipboardData", {
      value: { setData: (type: string, value: string) => data.set(type, value) },
    });
    return { event, data };
  };

  const copySegment = (overrides?: Partial<RecapCopyOptions>) => {
    const root = render();
    recapCopy(() => options(overrides))(root);

    const words = textIn(root, '[data-seg="2"]');
    const { event, data } = copyEvent();

    select([words, 0], [words, 5]);
    words.parentElement?.dispatchEvent(event);

    const html = data.get("text/html") ?? "";
    const written = new DOMParser().parseFromString(html, "text/html").body.firstElementChild;

    return { event, data, html, written };
  };

  it("writes a call quote for Reintersect composers and keeps the selected text for everything else", () => {
    const { event, data, written } = copySegment();
    const clip = decodeCallClip(written?.getAttribute(CALL_CLIP_ATTRIBUTE) ?? "");

    expect(event.defaultPrevented).toBe(true);
    expect(data.get("text/plain")).toBe("I can");
    expect(JSON.parse(written?.getAttribute("data-quote-source") ?? "null")).toMatchObject({
      kind: "call",
      id: "call_1",
      fromSeq: 2,
    });
    expect(Option.getOrThrow(clip).body).toMatchObject({ _tag: "transcript", fromSeq: 2 });
  });

  it("writes a linked blockquote for a share page, which no composer can quote from", () => {
    const { html, written } = copySegment({ call: SHARE_CALL });

    expect(written?.hasAttribute("data-quote-source")).toBe(false);
    expect(written?.hasAttribute(CALL_CLIP_ATTRIBUTE)).toBe(true);
    expect(html).toContain(`<a href="${SHARE}">Pricing</a>`);
  });

  it("leaves the browser's copy alone for text typed into a field", () => {
    const root = render();
    const input = document.createElement("div");

    input.setAttribute("contenteditable", "true");
    input.textContent = "a note";
    root.append(input);

    recapCopy(() => options())(root);

    const { event, data } = copyEvent();
    const text = input.firstChild;

    if (!text) throw new Error("the note is not rendered");

    select([text, 0], [text, 6]);
    input.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(false);
    expect(data.size).toBe(0);
  });
});

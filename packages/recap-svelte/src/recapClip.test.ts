import type { RecapChatMessage, RecapCopyOptions, RecapTranscriptSegment } from "./types";
import { decodeCallClip } from "@reintersect/tiptap/isomorphic";
import { Option } from "effect";
import { afterEach, describe, expect, it } from "vitest";
import { recapClipOfRange } from "./recapClip";
import { recapCopy } from "./recapCopy";

const RECAP = "https://app.reintersect.com/circles/eng/conversation/post_1/call/call_1/summary";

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
    '<section id="summary"><p>Northwind quoted $18 per seat.</p></section>',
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

const textIn = (root: Element, selector: string) => {
  const node = root.querySelector(selector)?.firstChild;

  if (!node) throw new Error(`${selector} is not rendered`);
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

const clipOf = (range: Range, overrides?: Partial<RecapCopyOptions>) =>
  Option.getOrThrow(
    recapClipOfRange({ range, text: range.toString(), options: options(overrides) }),
  );

afterEach(() => {
  document.body.replaceChildren();
  document.getSelection()?.removeAllRanges();
});

describe("recapClipOfRange", () => {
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
      {
        call: {
          source: {
            _tag: "share",
            url: "https://shared.reintersect.com/call/N01MfVlgN4haVNtZwBffueq9_ERHNfz5iSJj7NRlVU6",
          },
          title: "Pricing",
          timelineOriginMs: null,
        },
      },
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

  it("anchors a selection that takes in the author's name to the message without quoting it", () => {
    const root = render();
    const clip = clipOf(
      select(
        [textIn(root, "[data-recap-message] .head"), 0],
        [textIn(root, "[data-recap-message-body] p"), 8],
      ),
    );

    expect(clip.body).toStrictEqual({
      _tag: "text",
      anchor: { kind: "message", messageId: "msg_1" },
    });
  });

  it("links summary text to the recap, never as a quote of what was said", () => {
    const root = render();
    const summary = textIn(root, "#summary p");
    const clip = clipOf(select([summary, 0], [summary, 9]));

    expect(clip.body).toStrictEqual({ _tag: "text", anchor: null });
    expect(clip.text).toBe("Northwind");
  });

  it("links a selection across the page to the recap itself", () => {
    const root = render();
    const clip = clipOf(
      select([textIn(root, "#summary p"), 0], [textIn(root, '[data-seg="0"]'), 6]),
    );

    expect(clip.body).toStrictEqual({ _tag: "text", anchor: null });
  });

  it("makes no clip without a call or without any words", () => {
    const root = render();
    const summary = textIn(root, "#summary p");
    const range = select([summary, 0], [summary, 9]);

    expect(
      recapClipOfRange({ range, text: range.toString(), options: options({ call: null }) }),
    ).toStrictEqual(Option.none());
    expect(recapClipOfRange({ range, text: "   ", options: options() })).toStrictEqual(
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

  it("writes the clip for Reintersect composers and keeps the selected text for everything else", () => {
    const root = render();
    recapCopy(() => options())(root);

    const words = textIn(root, '[data-seg="2"]');
    const { event, data } = copyEvent();

    select([words, 0], [words, 5]);
    words.parentElement?.dispatchEvent(event);

    const html = data.get("text/html") ?? "";
    const written = new DOMParser().parseFromString(html, "text/html").body.firstElementChild;
    const clip = decodeCallClip(written?.getAttribute("data-rei-call-clip") ?? "");

    expect(event.defaultPrevented).toBe(true);
    expect(data.get("text/plain")).toBe("I can");
    expect(html).toContain(`<a href="${RECAP}?segment=2">Pricing</a>`);
    expect(Option.getOrThrow(clip).body).toMatchObject({ _tag: "transcript", fromSeq: 2 });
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

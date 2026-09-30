/// <reference lib="es2024.promise" />
// @vitest-environment jsdom

import type { ExternalReferenceDetails } from "@reintersect/effect/schema";
import type { JSONContent } from "@tiptap/core";
import type {
  ExternalReferenceAdapter,
  ResolvedCallShare,
} from "#svelte/nodes/externalReference/index.ts";
import {
  type CallClip,
  callClipHtml,
  ExternalReference,
  Quote,
} from "@reintersect/tiptap/isomorphic";
import { Editor } from "@tiptap/core";
import { Link } from "@tiptap/extension-link";
import { Slice } from "@tiptap/pm/model";
import { StarterKit } from "@tiptap/starter-kit";
import { Match, Option } from "effect";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PasteCallClip, readCallClip } from "./pasteCallClip";

const RECAP = "https://app.reintersect.com/circles/eng/conversation/post_1/call/call_1/summary";

const TOKEN = "N01MfVlgN4haVNtZwBffueq9_ERHNfz5iSJj7NRlVU6";

const SHARE = `https://shared.reintersect.com/call/${TOKEN}`;

const transcript: CallClip = {
  source: { _tag: "app", url: RECAP },
  title: "Pricing review",
  body: {
    _tag: "transcript",
    fromSeq: 4,
    toSeq: 4,
    startMs: 872_000,
    spokenAt: 1_790_000_872_000,
    turns: [{ name: "Ada Lovelace", text: "We hold eighteen dollars a seat." }],
  },
  text: "We hold eighteen dollars a seat.",
};

const summary: CallClip = {
  source: { _tag: "app", url: RECAP },
  title: "Pricing review",
  body: { _tag: "text", anchor: null },
  text: "Northwind holds $18 a seat.",
};

const callDetails = (access: "full" | "restricted"): ExternalReferenceDetails =>
  access === "full"
    ? {
        provider: "reintersect",
        kind: "call",
        access,
        identifier: "call_1",
        url: RECAP,
        title: "Pricing review",
        description: null,
        postId: "post_1",
        circleId: "circle_1",
      }
    : {
        provider: "reintersect",
        kind: "call",
        access,
        identifier: "call_1",
        url: RECAP,
        title: "Call",
        description: null,
      };

const editors: Editor[] = [];

interface SetupOptions {
  readonly adapter?: ExternalReferenceAdapter;
  readonly quotes?: boolean;
}

const setup = ({ adapter, quotes = true }: SetupOptions) => {
  const editor = new Editor({
    element: document.createElement("div"),
    extensions: [
      StarterKit.configure({ link: false }),
      Link,
      ExternalReference().baseNodeCreate(),
      ...(quotes ? [Quote().baseNodeCreate()] : []),
      PasteCallClip.configure({ adapter }),
    ],
    content: "<p></p>",
  });
  editors.push(editor);

  const paste = (html: string, text = "") => {
    const event = new Event("paste", { cancelable: true });

    Object.defineProperty(event, "clipboardData", {
      value: {
        getData: (type: string) =>
          Match.value(type).pipe(
            Match.when("text/html", () => html),
            Match.when("text/plain", () => text),
            Match.orElse(() => ""),
          ),
      },
    });
    return editor.view.someProp("handlePaste", (handler) =>
      handler(editor.view, event as ClipboardEvent, Slice.empty),
    );
  };

  return { editor, paste, types: () => (editor.getJSON().content ?? []).map(({ type }) => type) };
};

const resolver = () => {
  const pending = Promise.withResolvers<ExternalReferenceDetails>();
  const shared = Promise.withResolvers<ResolvedCallShare>();
  const adapter: ExternalReferenceAdapter = {
    onReferenceInserted: vi.fn(),
    resolve: vi.fn(() => pending.promise),
    resolveCallShare: vi.fn(() => shared.promise),
    scopeKey: () => "workspace-1",
    settingsHref: () => undefined,
    accountSettingsHref: () => undefined,
  };

  return { adapter, pending, shared };
};

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

const nodesOf = (content: JSONContent[] | undefined, type: string) =>
  (content ?? []).filter((node) => node.type === type);

afterEach(() => {
  editors.splice(0).forEach((editor) => {
    editor.destroy();
  });
});

describe("readCallClip", () => {
  it("reads the clip a recap copy wrote and ignores other HTML", () => {
    const event = (html: string) =>
      ({ clipboardData: { getData: () => html } }) as unknown as ClipboardEvent;

    expect(readCallClip(event(callClipHtml(transcript)))).toStrictEqual(Option.some(transcript));
    expect(readCallClip(event("<p>Hello</p>"))).toStrictEqual(Option.none());
  });
});

describe("pasting a call recap clip", () => {
  it("lands the words and a link at once, then a call quote once the call reads", async () => {
    const { adapter, pending } = resolver();
    const { editor, paste, types } = setup({ adapter });

    expect(paste(callClipHtml(transcript))).toBe(true);
    expect(types()).toStrictEqual(["blockquote", "paragraph", "paragraph"]);

    pending.resolve(callDetails("full"));
    await settle();

    const [quote] = nodesOf(editor.getJSON().content, "quote");

    expect(types()).toStrictEqual(["quote", "paragraph"]);
    expect(quote?.attrs?.source).toStrictEqual({
      kind: "call",
      id: "call_1",
      postId: "post_1",
      fromSeq: 4,
      toSeq: 4,
      startMs: 872_000,
      spokenAt: 1_790_000_872_000,
    });
    expect(adapter.onReferenceInserted).not.toHaveBeenCalled();
  });

  it("keeps the words and the link for someone who cannot open the call", async () => {
    const { adapter, pending } = resolver();
    const { editor, paste, types } = setup({ adapter });

    paste(callClipHtml(transcript));
    pending.resolve(callDetails("restricted"));
    await settle();

    expect(types()).toStrictEqual(["blockquote", "paragraph", "paragraph"]);
    expect(JSON.stringify(editor.getJSON())).toContain(`${RECAP}?segment=4`);
    expect(nodesOf(editor.getJSON().content, "quote")).toHaveLength(0);
  });

  it("quotes summary text beside a call chip and reports the chip", async () => {
    const { adapter, pending } = resolver();
    const { editor, paste, types } = setup({ adapter });

    paste(callClipHtml(summary));
    pending.resolve(callDetails("full"));
    await settle();

    const chip: JSONContent | undefined = editor.getJSON().content?.[1]?.content?.[0];

    expect(types()).toStrictEqual(["blockquote", "paragraph", "paragraph"]);
    expect(chip?.type).toBe("externalReference");
    expect(chip?.attrs).toMatchObject({ identifier: "call:call_1", url: RECAP });
    expect(adapter.onReferenceInserted).toHaveBeenCalledExactlyOnceWith({
      provider: "reintersect",
      source: "paste_recap",
      display: "chip",
    });
  });

  it("uses a chip at the moment where the composer has no quotes", async () => {
    const { adapter, pending } = resolver();
    const { editor, paste } = setup({ adapter, quotes: false });

    paste(callClipHtml(transcript));
    pending.resolve(callDetails("full"));
    await settle();

    const chip: JSONContent | undefined = editor.getJSON().content?.[1]?.content?.[0];

    expect(chip?.attrs?.url).toBe(`${RECAP}?segment=4`);
  });

  it("asks which call a share page clip came from and dates its quote on the call", async () => {
    const { adapter, shared } = resolver();
    const { editor, paste } = setup({ adapter });
    const clip: CallClip = {
      ...transcript,
      source: { _tag: "share", url: SHARE },
      body: { ...transcript.body, spokenAt: null } as CallClip["body"],
    };

    paste(callClipHtml(clip));
    shared.resolve({
      details: {
        ...(callDetails("full") as ResolvedCallShare["details"]),
        url: `${RECAP}?segment=4`,
      },
      timelineOriginMs: 1_790_000_000_000,
    });
    await settle();

    expect(adapter.resolveCallShare).toHaveBeenCalledExactlyOnceWith(SHARE);
    expect(adapter.resolve).not.toHaveBeenCalled();
    expect(nodesOf(editor.getJSON().content, "quote")[0]?.attrs?.source).toMatchObject({
      id: "call_1",
      spokenAt: 1_790_000_872_000,
    });
  });

  it("leaves pasted words alone once someone has edited them", async () => {
    const { adapter, pending } = resolver();
    const { editor, paste, types } = setup({ adapter });

    paste(callClipHtml(transcript));
    editor.commands.insertContentAt(2, "Edited ");
    pending.resolve(callDetails("full"));
    await settle();

    expect(types()).toStrictEqual(["blockquote", "paragraph", "paragraph"]);
  });

  it("keeps the words and the link without a reference adapter", async () => {
    const { paste, types } = setup({});

    expect(paste(callClipHtml(transcript))).toBe(true);
    await settle();
    expect(types()).toStrictEqual(["blockquote", "paragraph", "paragraph"]);
  });

  it("leaves any other paste to the rest of the editor", () => {
    const { paste } = setup({});

    expect(paste("<p>Plain words</p>", "Plain words")).toBeFalsy();
  });
});

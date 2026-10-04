// @vitest-environment jsdom

import type { CustomEmojiAdapter, CustomEmojiRecord } from "./adapter.ts";
import { Emoji } from "@reintersect/tiptap/isomorphic/emojiExtension";
import { Editor } from "@tiptap/core";
import { StarterKit } from "@tiptap/starter-kit";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CustomEmoji } from "./extension.ts";

vi.mock("./StaticCustomEmoji.svelte", () => ({ default: () => undefined }));
const uiStubs = vi.hoisted(() => {
  const create = () => ({
    cn: (...classes: unknown[]) => classes.filter(Boolean).join(" "),
  });
  const cache: { stubs?: Promise<Awaited<ReturnType<typeof create>>> } = {};

  return () => (cache.stubs ??= Promise.resolve(create()));
});

vi.mock("@reintersect/ui/utils", async (importOriginal) => {
  const { cn } = await uiStubs();

  return { ...(await importOriginal<Record<string, unknown>>()), cn };
});

const SHIPIT: CustomEmojiRecord = {
  id: "emoji-shipit",
  name: "shipit",
  teamId: null,
  src: "https://cdn.example.com/shipit.png",
  srcset: undefined,
  animated: false,
  colourMap: null,
  meaning: null,
  caption: null,
  addedByMemberId: null,
  createdAt: 0,
  deletedAt: null,
  aliases: ["sail"],
};

const CPP: CustomEmojiRecord = { ...SHIPIT, id: "emoji-cpp", name: "c++", aliases: [] };

const SHIP_DOT_IT: CustomEmojiRecord = {
  ...SHIPIT,
  id: "emoji-ship-dot-it",
  name: "ship.it",
  aliases: [],
};

const RECORDS = [SHIPIT, CPP, SHIP_DOT_IT];

const adapter: CustomEmojiAdapter = {
  loading: false,
  all: RECORDS,
  offered: RECORDS,
  byId: (id) => RECORDS.find((record) => record.id === id),
  byName: (name) => RECORDS.find((record) => record.name === name || record.aliases.includes(name)),
  sourceOf: () => ({ kind: "workspace", name: "Acme" }),
  manageHref: () => undefined,
  imageResolver: (image) => image ?? undefined,
};

const editors: Editor[] = [];

const createEditor = (content = "<p></p>") => {
  const editor = new Editor({
    content,
    element: document.createElement("div"),
    extensions: [
      StarterKit,
      Emoji.configure(),
      CustomEmoji.configure({
        contexts: new Map([[Symbol.for("@reintersect/tiptap/custom-emoji-adapter"), adapter]]),
      }),
    ],
  });
  editors.push(editor);

  return editor;
};

const typeText = (editor: Editor, text: string) => {
  for (const character of text) {
    const { from, to } = editor.state.selection;
    const handled = editor.view.someProp("handleTextInput", (handleTextInput) =>
      handleTextInput(editor.view, from, to, character, () =>
        editor.state.tr.insertText(character, from, to),
      ),
    );

    if (!handled) editor.view.dispatch(editor.state.tr.insertText(character, from, to));
  }
};

const createPasteEvent = (text: string) => {
  const event = new Event("paste", { bubbles: true, cancelable: true });
  Object.defineProperty(event, "clipboardData", {
    value: { getData: (type: string) => (type === "text/plain" ? text : "") },
  });

  return event as ClipboardEvent;
};

const paragraphContent = (editor: Editor) => editor.getJSON().content?.[0]?.content;

afterEach(() => {
  editors.splice(0).forEach((editor) => {
    editor.destroy();
  });
});

describe("custom emoji shortcode rules", () => {
  it("converts a typed known shortcode into a custom emoji node", () => {
    const editor = createEditor();

    typeText(editor, "hi :shipit:");

    expect(paragraphContent(editor)).toEqual([
      { type: "text", text: "hi " },
      { type: "customEmoji", attrs: { id: "emoji-shipit", name: "shipit" } },
    ]);
  });

  it("converts shortcodes that use plus and dot characters", () => {
    const editor = createEditor();

    typeText(editor, ":c++: :ship.it:");

    expect(paragraphContent(editor)).toEqual([
      { type: "customEmoji", attrs: { id: "emoji-cpp", name: "c++" } },
      { type: "text", text: " " },
      { type: "customEmoji", attrs: { id: "emoji-ship-dot-it", name: "ship.it" } },
    ]);
  });

  it("inserts the canonical name when a typed alias resolves", () => {
    const editor = createEditor();

    typeText(editor, "hi :sail:");

    expect(paragraphContent(editor)).toEqual([
      { type: "text", text: "hi " },
      { type: "customEmoji", attrs: { id: "emoji-shipit", name: "shipit" } },
    ]);
  });

  it("leaves an unknown shortcode as text", () => {
    const editor = createEditor();

    typeText(editor, ":unknown:");

    expect(paragraphContent(editor)).toEqual([{ type: "text", text: ":unknown:" }]);
  });

  it("does not convert a shortcode glued to a preceding word", () => {
    const editor = createEditor();

    typeText(editor, "word:shipit:");

    expect(paragraphContent(editor)).toEqual([{ type: "text", text: "word:shipit:" }]);
  });

  it("converts every known shortcode in pasted text", () => {
    const editor = createEditor();
    const text = "hi :shipit: there :nope: :shipit:";

    editor.view.pasteText(text, createPasteEvent(text));

    expect(paragraphContent(editor)).toEqual([
      { type: "text", text: "hi " },
      { type: "customEmoji", attrs: { id: "emoji-shipit", name: "shipit" } },
      { type: "text", text: " there :nope: " },
      { type: "customEmoji", attrs: { id: "emoji-shipit", name: "shipit" } },
    ]);
  });

  it("parses Reintersect-origin custom emoji HTML", () => {
    const editor = createEditor(
      '<p><span data-type="customEmoji" data-id="emoji-shipit" data-name="shipit">:shipit:</span></p>',
    );

    expect(paragraphContent(editor)).toEqual([
      { type: "customEmoji", attrs: { id: "emoji-shipit", name: "shipit" } },
    ]);
  });
});

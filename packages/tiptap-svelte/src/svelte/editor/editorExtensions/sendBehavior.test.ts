// @vitest-environment jsdom

import type { JSONContent } from "@tiptap/core";
import {
  agentShiftEnter,
  EditorIdExtension,
  getTableExtensions,
} from "@reintersect/tiptap/isomorphic";
import { Editor } from "@tiptap/core";
import { NodeSelection } from "@tiptap/pm/state";
import { StarterKit } from "@tiptap/starter-kit";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getPresetExtensions } from "#svelte/editor/presets/presets.ts";
import { blocks } from "#svelte/editor/suggestions/slashMenu/blocks.ts";
import { sendBehavior } from "./sendBehavior";
import { SEND_BEHAVIOR_CONTEXT_KEY, type SendSurface } from "./sendBehaviorContext";
import { useSuggestionState } from "./suggestionState.svelte";

vi.mock("@reintersect/ui", () => ({}));
vi.mock("@reintersect/ui/isMobile", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useIsPhone: () => ({ current: false }),
}));
vi.mock("@reintersect/ui/video-player", () => ({
  findActiveCue: vi.fn(),
  loadMediaElements: vi.fn(async () => undefined),
  probeVideoFile: vi.fn(),
  VideoController: class MockVideoController {},
  VideoPauseOverlay: vi.fn(),
  VideoReactionMarkers: vi.fn(),
  VideoSurface: vi.fn(),
  VideoTranscriptPanel: vi.fn(),
}));

const EDITOR_ID = "send-behavior-editor";

interface MakeEditorOptions {
  content?: string | JSONContent;
  sendsOnEnter?: boolean;
  withContext?: boolean;
  onSend?: (() => void) | undefined;
  onModSend?: (() => boolean) | undefined;
  agentPrompt?: boolean;
  surface?: SendSurface;
  tables?: boolean;
}

const makeEditor = ({
  content = "<p>Message</p>",
  sendsOnEnter = false,
  withContext = true,
  onSend,
  onModSend,
  agentPrompt = false,
  surface = "messages",
  tables = false,
}: MakeEditorOptions = {}) => {
  const contexts = withContext
    ? new Map([[SEND_BEHAVIOR_CONTEXT_KEY, { sendsOnEnter: () => sendsOnEnter }]])
    : new Map();

  return new Editor({
    content,
    element: document.createElement("div"),
    extensions: [
      StarterKit,
      ...(tables ? getTableExtensions() : []),
      EditorIdExtension.configure({ editorId: EDITOR_ID }),
      sendBehavior.configure({ contexts, surface, onSend, onModSend }),
      ...(agentPrompt ? [agentShiftEnter] : []),
    ],
  });
};

const pressEnter = (editor: Editor, modifier?: "ctrlKey" | "shiftKey") => {
  editor.view.dom.dispatchEvent(
    new KeyboardEvent("keydown", {
      bubbles: true,
      cancelable: true,
      key: "Enter",
      ...(modifier ? { [modifier]: true } : {}),
    }),
  );
};

const paragraphCount = (editor: Editor) =>
  editor.state.doc.content.content.filter((node) => node.type.name === "paragraph").length;

const hardBreakCount = (editor: Editor) => {
  const breaks: number[] = [];
  editor.state.doc.descendants((node, position) => {
    if (node.type.name === "hardBreak") breaks.push(position);
  });

  return breaks.length;
};

const editors: Editor[] = [];

const track = (editor: Editor) => {
  editors.push(editor);
  editor.commands.focus("end");

  return editor;
};

afterEach(() => {
  while (editors.length > 0) {
    editors.pop()?.destroy();
  }
});

describe("enter sends", () => {
  it("sends on Enter without editing the document", () => {
    const onSend = vi.fn();
    const editor = track(makeEditor({ sendsOnEnter: true, onSend }));

    pressEnter(editor);

    expect(onSend).toHaveBeenCalledOnce();
    expect(paragraphCount(editor)).toBe(1);
  });

  it("makes Mod+Enter split the paragraph instead of sending", () => {
    const onSend = vi.fn();
    const editor = track(makeEditor({ sendsOnEnter: true, onSend }));

    pressEnter(editor, "ctrlKey");

    expect(onSend).not.toHaveBeenCalled();
    expect(paragraphCount(editor)).toBe(2);
    expect(hardBreakCount(editor)).toBe(0);
  });

  it("makes Mod+Enter split list items", () => {
    const onSend = vi.fn();
    const editor = track(
      makeEditor({ content: "<ul><li><p>Item</p></li></ul>", sendsOnEnter: true, onSend }),
    );

    pressEnter(editor, "ctrlKey");

    expect(onSend).not.toHaveBeenCalled();
    expect(editor.view.dom.querySelectorAll("li")).toHaveLength(2);
  });

  it("makes Mod+Enter insert a newline inside code blocks", () => {
    const onSend = vi.fn();
    const editor = track(
      makeEditor({ content: "<pre><code>code</code></pre>", sendsOnEnter: true, onSend }),
    );

    pressEnter(editor, "ctrlKey");

    expect(onSend).not.toHaveBeenCalled();
    expect(editor.getText()).toContain("code\n");
  });
});

describe("mod+enter sends", () => {
  it("preserves the agent's list splitting on Shift+Enter", () => {
    const editor = track(
      makeEditor({
        content: "<ul><li><p>Item</p></li></ul>",
        agentPrompt: true,
      }),
    );

    pressEnter(editor, "shiftKey");

    expect(editor.view.dom.querySelectorAll("li")).toHaveLength(2);
    expect(hardBreakCount(editor)).toBe(0);
  });

  it("reveals the caret after Shift+Enter inserts a soft line break", () => {
    const onSend = vi.fn();
    const editor = track(makeEditor({ onSend }));
    const scrollRequests: boolean[] = [];
    editor.on("transaction", ({ transaction }) => {
      scrollRequests.push(transaction.scrolledIntoView);
    });

    pressEnter(editor, "shiftKey");

    expect(onSend).not.toHaveBeenCalled();
    expect(paragraphCount(editor)).toBe(1);
    expect(hardBreakCount(editor)).toBe(1);
    expect(scrollRequests).toEqual([true]);
  });

  it("sends on Mod+Enter without inserting a hard break", () => {
    const onSend = vi.fn();
    const editor = track(makeEditor({ onSend }));

    pressEnter(editor, "ctrlKey");

    expect(onSend).toHaveBeenCalledOnce();
    expect(hardBreakCount(editor)).toBe(0);
  });

  it("leaves Enter to the default editing chain", () => {
    const onSend = vi.fn();
    const editor = track(makeEditor({ onSend }));

    pressEnter(editor);

    expect(onSend).not.toHaveBeenCalled();
    expect(paragraphCount(editor)).toBe(2);
  });

  it("defaults to Mod+Enter when no context is provided", () => {
    const onSend = vi.fn();
    const editor = track(makeEditor({ withContext: false, onSend }));

    pressEnter(editor);
    expect(onSend).not.toHaveBeenCalled();

    pressEnter(editor, "ctrlKey");
    expect(onSend).toHaveBeenCalledOnce();
  });
});

describe("open suggestions", () => {
  const suggestionId = `${EDITOR_ID}-emojilist`;

  it("leaves Enter to the suggestion and consumes Mod+Enter", () => {
    const onSend = vi.fn();
    const editor = track(makeEditor({ sendsOnEnter: true, onSend }));
    const suggestionState = useSuggestionState();
    suggestionState.attachSuggestion(suggestionId, true);

    try {
      pressEnter(editor);
      expect(onSend).not.toHaveBeenCalled();
      expect(paragraphCount(editor)).toBe(2);

      pressEnter(editor, "ctrlKey");
      expect(onSend).not.toHaveBeenCalled();
      expect(paragraphCount(editor)).toBe(2);
      expect(hardBreakCount(editor)).toBe(0);
    } finally {
      suggestionState.detachSuggestion(suggestionId);
    }
  });
});

describe("without onSend", () => {
  it("keeps stock behavior on both keys", () => {
    const editor = track(makeEditor({ sendsOnEnter: true }));

    pressEnter(editor);
    expect(paragraphCount(editor)).toBe(2);

    pressEnter(editor, "ctrlKey");
    expect(hardBreakCount(editor)).toBe(1);
  });
});

describe("onModSend", () => {
  it("consumes Mod-Enter when the handler accepts it", () => {
    const onSend = vi.fn();
    const onModSend = vi.fn(() => true);
    const editor = track(makeEditor({ sendsOnEnter: true, onSend, onModSend }));

    pressEnter(editor, "ctrlKey");

    expect(onModSend).toHaveBeenCalledOnce();
    expect(onSend).not.toHaveBeenCalled();
    expect(paragraphCount(editor)).toBe(1);
    expect(hardBreakCount(editor)).toBe(0);
  });

  it("falls through to the newline when the handler declines", () => {
    const onSend = vi.fn();
    const onModSend = vi.fn(() => false);
    const editor = track(makeEditor({ sendsOnEnter: true, onSend, onModSend }));

    pressEnter(editor, "ctrlKey");

    expect(onModSend).toHaveBeenCalledOnce();
    expect(onSend).not.toHaveBeenCalled();
    expect(paragraphCount(editor)).toBe(2);
  });

  it("still sends on Mod-Enter for surfaces that send with it", () => {
    const onSend = vi.fn();
    const onModSend = vi.fn(() => false);
    const editor = track(makeEditor({ sendsOnEnter: false, onSend, onModSend }));

    pressEnter(editor, "ctrlKey");

    expect(onModSend).toHaveBeenCalledOnce();
    expect(onSend).toHaveBeenCalledOnce();
  });

  it("leaves plain Enter alone", () => {
    const onSend = vi.fn();
    const onModSend = vi.fn(() => true);
    const editor = track(makeEditor({ sendsOnEnter: true, onSend, onModSend }));

    pressEnter(editor);

    expect(onModSend).not.toHaveBeenCalled();
    expect(onSend).toHaveBeenCalledOnce();
  });
});

describe("circle chat", () => {
  const TABLE_DOC: JSONContent = {
    type: "doc",
    content: [
      {
        type: "table",
        content: [
          {
            type: "tableRow",
            content: [
              {
                type: "tableCell",
                content: [{ type: "paragraph", content: [{ type: "text", text: "Cell" }] }],
              },
            ],
          },
        ],
      },
    ],
  };

  const circleChat = (options: MakeEditorOptions = {}) =>
    track(makeEditor({ surface: "circleChat", sendsOnEnter: true, ...options }));

  const topLevelTypes = (editor: Editor) =>
    editor.state.doc.content.content.map((node) => node.type.name);

  const tableParagraphCount = (editor: Editor) => {
    const paragraphs: string[] = [];
    editor.state.doc.firstChild?.descendants((node) => {
      if (node.type.name === "paragraph") paragraphs.push(node.textContent);
    });

    return paragraphs.length;
  };

  it("sends on Enter from a paragraph without editing it", () => {
    const onSend = vi.fn();
    const editor = circleChat({ onSend });

    pressEnter(editor);

    expect(onSend).toHaveBeenCalledOnce();
    expect(paragraphCount(editor)).toBe(1);
  });

  it("splits a paragraph on Control+Enter without sending", () => {
    const onSend = vi.fn();
    const editor = circleChat({ onSend });

    pressEnter(editor, "ctrlKey");

    expect(onSend).not.toHaveBeenCalled();
    expect(paragraphCount(editor)).toBe(2);
    expect(hardBreakCount(editor)).toBe(0);
  });

  it.each(["ul", "ol"])("splits %s list items on Control+Enter without sending", (tag) => {
    const onSend = vi.fn();
    const editor = circleChat({ content: `<${tag}><li><p>Item</p></li></${tag}>`, onSend });

    pressEnter(editor, "ctrlKey");

    expect(onSend).not.toHaveBeenCalled();
    expect(editor.view.dom.querySelectorAll("li")).toHaveLength(2);
    expect(hardBreakCount(editor)).toBe(0);
  });

  it("starts a new paragraph on Shift+Enter without sending and reveals the caret", () => {
    const onSend = vi.fn();
    const editor = circleChat({ onSend });
    const scrollRequests: boolean[] = [];
    editor.on("transaction", ({ transaction }) => {
      scrollRequests.push(transaction.scrolledIntoView);
    });

    pressEnter(editor, "shiftKey");

    expect(onSend).not.toHaveBeenCalled();
    expect(paragraphCount(editor)).toBe(2);
    expect(hardBreakCount(editor)).toBe(0);
    expect(editor.state.selection.$from.parent.textContent).toBe("");
    expect(scrollRequests).toEqual([true]);
  });

  it("splits a paragraph at the caret on Shift+Enter", () => {
    const editor = circleChat({ content: "<p>BeforeAfter</p>" });
    editor.commands.setTextSelection(7);

    pressEnter(editor, "shiftKey");

    expect(editor.getHTML()).toBe("<p>Before</p><p>After</p>");
    expect(editor.state.selection.$from.parent.textContent).toBe("After");
    expect(editor.state.selection.$from.parentOffset).toBe(0);
    expect(hardBreakCount(editor)).toBe(0);
  });

  it("replaces selected text with a paragraph boundary on Shift+Enter", () => {
    const editor = circleChat({ content: "<p>Before selected After</p>" });
    editor.commands.setTextSelection({ from: 7, to: 17 });

    pressEnter(editor, "shiftKey");

    expect(editor.getHTML()).toBe("<p>Before</p><p>After</p>");
    expect(hardBreakCount(editor)).toBe(0);
  });

  it.each([1, 2])(
    "preserves %i trailing blank paragraphs when splitting the previous paragraph",
    (count) => {
      const trailingParagraphs = "<p></p>".repeat(count);
      const editor = circleChat({ content: `<p>Message</p>${trailingParagraphs}` });
      editor.commands.setTextSelection(8);

      pressEnter(editor, "shiftKey");

      expect(editor.getHTML()).toBe(`<p>Message</p><p></p>${trailingParagraphs}`);
      expect(editor.state.selection.$from.parent.textContent).toBe("");
      expect(editor.state.selection.from).toBe(10);
      expect(hardBreakCount(editor)).toBe(0);
    },
  );

  it("sends on Enter from a list and adds an item on Shift+Enter", () => {
    const onSend = vi.fn();
    const editor = circleChat({ content: "<ul><li><p>Item</p></li></ul>", onSend });

    pressEnter(editor, "shiftKey");

    expect(onSend).not.toHaveBeenCalled();
    expect(editor.view.dom.querySelectorAll("li")).toHaveLength(2);
    expect(hardBreakCount(editor)).toBe(0);

    pressEnter(editor);

    expect(onSend).toHaveBeenCalledOnce();
  });

  it("adds a line on Enter inside a code block and sends on Mod+Enter", () => {
    const onSend = vi.fn();
    const editor = circleChat({ content: "<pre><code>code</code></pre>", onSend });

    pressEnter(editor);

    expect(onSend).not.toHaveBeenCalled();
    expect(editor.getText()).toContain("code\n");

    pressEnter(editor, "ctrlKey");

    expect(onSend).toHaveBeenCalledOnce();
  });

  it("adds a line on Shift+Enter inside a code block instead of leaving it", () => {
    const onSend = vi.fn();
    const editor = circleChat({ content: "<pre><code>code</code></pre>", onSend });

    pressEnter(editor, "shiftKey");

    expect(onSend).not.toHaveBeenCalled();
    expect(editor.state.selection.$from.parent.type.name).toBe("codeBlock");
    expect(editor.getText()).toContain("code\n");
    expect(hardBreakCount(editor)).toBe(0);
  });

  it("moves out of a heading into one fresh paragraph on Shift+Enter", () => {
    const onSend = vi.fn();
    const editor = circleChat({ content: "<h2>Launch plan</h2>", onSend });

    pressEnter(editor, "shiftKey");

    expect(onSend).not.toHaveBeenCalled();
    expect(topLevelTypes(editor)).toEqual(["heading", "paragraph"]);
    expect(editor.state.doc.firstChild?.textContent).toBe("Launch plan");
    expect(editor.state.selection.$from.parent.type.name).toBe("paragraph");
    expect(hardBreakCount(editor)).toBe(0);
  });

  it("lifts an empty list item out of the list on Shift+Enter", () => {
    const onSend = vi.fn();
    const editor = circleChat({ content: "<ul><li><p>Item</p></li></ul>", onSend });

    pressEnter(editor, "shiftKey");
    pressEnter(editor, "shiftKey");

    const { $from } = editor.state.selection;

    expect(onSend).not.toHaveBeenCalled();
    expect(editor.view.dom.querySelectorAll("li")).toHaveLength(1);
    expect(topLevelTypes(editor)).toEqual(["bulletList", "paragraph"]);
    expect($from.parent.type.name).toBe("paragraph");
    expect($from.depth).toBe(1);
    expect(hardBreakCount(editor)).toBe(0);
  });

  it("adds a numbered item on Shift+Enter in an ordered list", () => {
    const editor = circleChat({ content: "<ol><li><p>First</p></li></ol>" });

    pressEnter(editor, "shiftKey");

    expect(editor.view.dom.querySelectorAll("ol > li")).toHaveLength(2);
    expect(hardBreakCount(editor)).toBe(0);
  });

  it("adds a quoted line on Shift+Enter and leaves the quote from an empty one", () => {
    const onSend = vi.fn();
    const editor = circleChat({ content: "<blockquote><p>Quote</p></blockquote>", onSend });

    pressEnter(editor, "shiftKey");

    expect(editor.state.doc.firstChild?.childCount).toBe(2);
    expect(editor.state.selection.$from.node(1).type.name).toBe("blockquote");

    pressEnter(editor, "shiftKey");

    const { $from } = editor.state.selection;

    expect(onSend).not.toHaveBeenCalled();
    expect(topLevelTypes(editor)).toEqual(["blockquote", "paragraph"]);
    expect(editor.state.doc.firstChild?.childCount).toBe(1);
    expect($from.depth).toBe(1);
    expect($from.parent.type.name).toBe("paragraph");
    expect(hardBreakCount(editor)).toBe(0);
  });

  it("keeps a soft line on Shift+Enter inside a table cell", () => {
    const onSend = vi.fn();
    const editor = circleChat({ content: TABLE_DOC, tables: true, onSend });

    pressEnter(editor, "shiftKey");

    expect(onSend).not.toHaveBeenCalled();
    expect(tableParagraphCount(editor)).toBe(1);
    expect(hardBreakCount(editor)).toBe(1);
  });

  it("adds a line on Enter inside a table cell and sends on Mod+Enter", () => {
    const onSend = vi.fn();
    const editor = circleChat({ content: TABLE_DOC, tables: true, onSend });

    pressEnter(editor);

    expect(onSend).not.toHaveBeenCalled();
    expect(tableParagraphCount(editor)).toBe(2);

    pressEnter(editor, "ctrlKey");

    expect(onSend).toHaveBeenCalledOnce();
  });

  it("adds a line on Enter and sends on Mod+Enter when Enter does not send", () => {
    const onSend = vi.fn();
    const editor = circleChat({ sendsOnEnter: false, onSend });

    pressEnter(editor);

    expect(onSend).not.toHaveBeenCalled();
    expect(paragraphCount(editor)).toBe(2);

    pressEnter(editor, "ctrlKey");

    expect(onSend).toHaveBeenCalledOnce();
  });

  it("leaves Enter to an open suggestion and never sends while it is open", () => {
    const onSend = vi.fn();
    const editor = circleChat({ onSend });
    const suggestionId = `${EDITOR_ID}-slashmenu`;
    const suggestionState = useSuggestionState();
    suggestionState.attachSuggestion(suggestionId, true);

    try {
      pressEnter(editor);
      pressEnter(editor, "ctrlKey");

      expect(onSend).not.toHaveBeenCalled();
    } finally {
      suggestionState.detachSuggestion(suggestionId);
    }
  });

  it("keeps a fresh paragraph below a block that ends the message", () => {
    const editor = circleChat();

    editor.commands.setCodeBlock();

    expect(editor.state.doc.childCount).toBe(2);
    expect(editor.state.doc.lastChild?.type.name).toBe("paragraph");
    expect(editor.state.selection.$from.parent.type.name).toBe("codeBlock");
  });

  it("moves the caret onto the fresh paragraph below an inserted block without text", () => {
    const editor = circleChat();

    editor.commands.insertContentAt(editor.state.doc.content.size, { type: "horizontalRule" });

    const { doc, selection } = editor.state;

    expect(doc.lastChild?.type.name).toBe("paragraph");
    expect(selection.$head.parent.type.name).toBe("paragraph");
    expect(selection.from).toBe(doc.content.size - 1);
  });

  it("leaves the caret alone below inserted blocks on other surfaces", () => {
    const editor = track(makeEditor({ sendsOnEnter: true }));

    editor.commands.insertContentAt(editor.state.doc.content.size, { type: "horizontalRule" });

    const { doc, selection } = editor.state;

    expect(doc.lastChild?.type.name).toBe("paragraph");
    expect(selection.from).not.toBe(doc.content.size - 1);
  });
});

describe("circle chat composer preset", () => {
  const composerEditor = (onSend: () => void) =>
    track(
      new Editor({
        element: document.createElement("div"),
        extensions: getPresetExtensions(
          "messages",
          new Map([[SEND_BEHAVIOR_CONTEXT_KEY, { sendsOnEnter: () => true }]]),
          { sendSurface: "circleChat", tables: true, onSend },
        ),
      }),
    );

  const type = (editor: Editor, text: string) => {
    editor.view.dispatch(editor.state.tr.insertText(text));
  };

  const pickBlock = (editor: Editor, alias: string) => {
    const query = `/${alias}`;
    const block = blocks.find((item) => item.alias.includes(alias));
    if (!block) throw new Error(`No slash block for ${alias}`);

    type(editor, query);

    const { from } = editor.state.selection;
    block.command({ editor, range: { from: from - query.length, to: from } });
  };

  const topLevel = (editor: Editor) =>
    editor.state.doc.content.content.map((node) => [node.type.name, node.textContent]);

  const pageErrors: unknown[] = [];
  const recordPageError = (event: ErrorEvent) => {
    pageErrors.push(event.error);
  };

  afterEach(() => {
    window.removeEventListener("error", recordPageError);
    pageErrors.length = 0;
  });

  const watchPageErrors = () => window.addEventListener("error", recordPageError);

  it.each([
    ["h2", "heading"],
    ["ul", "bulletList"],
    ["ol", "orderedList"],
    ["quote", "blockquote"],
  ])("applies slash-menu %s only to the paragraph after Shift+Enter", (alias, nodeType) => {
    const onSend = vi.fn();
    const editor = composerEditor(onSend);
    watchPageErrors();

    type(editor, "Keep this paragraph");
    pressEnter(editor, "shiftKey");
    pickBlock(editor, alias);
    type(editor, "Formatted block");

    expect(pageErrors).toEqual([]);
    expect(onSend).not.toHaveBeenCalled();
    expect(topLevel(editor)).toEqual([
      ["paragraph", "Keep this paragraph"],
      [nodeType, "Formatted block"],
      ["paragraph", ""],
    ]);
    expect(hardBreakCount(editor)).toBe(0);
  });

  it("selects and deletes a slash-menu separator with consecutive Backspaces", () => {
    const editor = composerEditor(vi.fn());
    pickBlock(editor, "separator");
    const backspace = () =>
      editor.view.dom.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Backspace", bubbles: true, cancelable: true }),
      );

    backspace();

    expect(editor.state.selection).toBeInstanceOf(NodeSelection);
    expect(editor.view.dom.querySelector("hr.ProseMirror-selectednode")).not.toBeNull();

    backspace();

    expect(topLevel(editor)).toEqual([["paragraph", ""]]);
  });

  it("leaves a slash-menu heading for one fresh paragraph without page errors", () => {
    const onSend = vi.fn();
    const editor = composerEditor(onSend);
    watchPageErrors();

    pickBlock(editor, "h2");
    type(editor, "Launch plan");
    pressEnter(editor, "shiftKey");
    type(editor, "Copy is locked, shipping tomorrow");

    expect(pageErrors).toEqual([]);
    expect(onSend).not.toHaveBeenCalled();
    expect(topLevel(editor)).toEqual([
      ["heading", "Launch plan"],
      ["paragraph", "Copy is locked, shipping tomorrow"],
    ]);
  });

  it("leaves a list from an empty item onto one fresh paragraph without page errors", () => {
    const onSend = vi.fn();
    const editor = composerEditor(onSend);
    watchPageErrors();

    pickBlock(editor, "ul");
    type(editor, "Item");
    pressEnter(editor, "shiftKey");
    pressEnter(editor, "shiftKey");
    type(editor, "After the list");

    expect(pageErrors).toEqual([]);
    expect(onSend).not.toHaveBeenCalled();
    expect(topLevel(editor)).toEqual([
      ["bulletList", "Item"],
      ["paragraph", "After the list"],
    ]);
  });

  it("leaves a quote from an empty line onto one fresh paragraph without page errors", () => {
    const onSend = vi.fn();
    const editor = composerEditor(onSend);
    watchPageErrors();

    pickBlock(editor, "quote");
    type(editor, "Quote");
    pressEnter(editor, "shiftKey");
    type(editor, "Second line");
    pressEnter(editor, "shiftKey");
    pressEnter(editor, "shiftKey");
    type(editor, "After the quote");

    expect(pageErrors).toEqual([]);
    expect(onSend).not.toHaveBeenCalled();
    expect(editor.state.doc.firstChild?.childCount).toBe(2);
    expect(topLevel(editor)).toEqual([
      ["blockquote", "QuoteSecond line"],
      ["paragraph", "After the quote"],
    ]);
  });

  it("keeps the trailing paragraph below a list item that splits", () => {
    const editor = composerEditor(vi.fn());
    watchPageErrors();

    pickBlock(editor, "ul");
    type(editor, "Item");
    pressEnter(editor, "shiftKey");

    expect(pageErrors).toEqual([]);
    expect(topLevel(editor)).toEqual([
      ["bulletList", "Item"],
      ["paragraph", ""],
    ]);
    expect(editor.view.dom.querySelectorAll("li")).toHaveLength(2);
  });
});

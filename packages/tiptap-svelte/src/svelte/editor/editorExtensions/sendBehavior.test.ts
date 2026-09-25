// @vitest-environment jsdom

import { agentShiftEnter, EditorIdExtension } from "@reintersect/tiptap/isomorphic";
import { Editor } from "@tiptap/core";
import { StarterKit } from "@tiptap/starter-kit";
import { afterEach, describe, expect, it, vi } from "vitest";
import { sendBehavior } from "./sendBehavior";
import { SEND_BEHAVIOR_CONTEXT_KEY } from "./sendBehaviorContext";
import { useSuggestionState } from "./suggestionState.svelte";

const EDITOR_ID = "send-behavior-editor";

interface MakeEditorOptions {
  content?: string;
  sendsOnEnter?: boolean;
  withContext?: boolean;
  onSend?: (() => void) | undefined;
  onModSend?: (() => boolean) | undefined;
  agentPrompt?: boolean;
}

const makeEditor = ({
  content = "<p>Message</p>",
  sendsOnEnter = false,
  withContext = true,
  onSend,
  onModSend,
  agentPrompt = false,
}: MakeEditorOptions = {}) => {
  const contexts = withContext
    ? new Map([[SEND_BEHAVIOR_CONTEXT_KEY, { sendsOnEnter: () => sendsOnEnter }]])
    : new Map();

  return new Editor({
    content,
    element: document.createElement("div"),
    extensions: [
      StarterKit,
      EditorIdExtension.configure({ editorId: EDITOR_ID }),
      sendBehavior.configure({ contexts, surface: "messages", onSend, onModSend }),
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
  let count = 0;
  editor.state.doc.descendants((node) => {
    if (node.type.name === "hardBreak") count += 1;
  });

  return count;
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

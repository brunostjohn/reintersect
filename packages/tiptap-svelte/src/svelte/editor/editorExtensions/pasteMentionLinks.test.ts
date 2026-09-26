// @vitest-environment jsdom

import { Mention, MentionIdSchema, makeMentionNode } from "@reintersect/tiptap/isomorphic";
import { Editor } from "@tiptap/core";
import { Link } from "@tiptap/extension-link";
import { Slice } from "@tiptap/pm/model";
import { StarterKit } from "@tiptap/starter-kit";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PasteMentionLinks } from "./pasteMentionLinks";

const POST_URL = "https://app.reintersect.com/circles/product/conversation/post-1";
const AGENT_CONVERSATION_URL = "https://app.reintersect.com/agents/conversation-1";

const editors: Editor[] = [];

const createPasteEvent = (text: string) => {
  const event = new Event("paste", { bubbles: true, cancelable: true });
  Object.defineProperty(event, "clipboardData", {
    value: { getData: (type: string) => (type === "text/plain" ? text : "") },
  });
  return event as ClipboardEvent;
};

const createEditor = (
  resolveLink: (url: URL) => Promise<ReturnType<typeof makeMentionNode> | undefined> | undefined,
  content = "<p></p>",
  deferToReferences?: (url: URL) => boolean,
) => {
  const editor = new Editor({
    content,
    element: document.createElement("div"),
    extensions: [
      StarterKit.configure({ link: false }),
      Link,
      Mention().baseNodeCreate(),
      PasteMentionLinks.configure({ resolveLink, deferToReferences }),
    ],
  });
  editors.push(editor);

  const paste = (text: string) => {
    const event = createPasteEvent(text);
    const handled =
      editor.view.someProp("handlePaste", (handler) => handler(editor.view, event, Slice.empty)) ??
      false;
    return { event, handled };
  };

  return { editor, paste };
};

const postMention = makeMentionNode({
  id: MentionIdSchema.make("post-1"),
  itemType: "post",
  text: "Launch plan",
  emoji: "🚀",
  contextLabel: "Product",
});

const agentConversationMention = makeMentionNode({
  id: MentionIdSchema.make("conversation-1"),
  itemType: "agentConversation",
  text: "Replica drift triage",
  contextLabel: null,
});

afterEach(() => {
  editors.splice(0).forEach((editor) => {
    editor.destroy();
  });
});

describe("pasted mention links", () => {
  it("keeps a recognized URL linked while resolving, then replaces it with a mention", async () => {
    const resolution = new Promise<ReturnType<typeof makeMentionNode> | undefined>((resolve) => {
      queueMicrotask(() => resolve(postMention));
    });
    const resolveLink = vi.fn(() => resolution);
    const { editor, paste } = createEditor(resolveLink);

    const { event, handled } = paste(POST_URL);

    expect(handled).toBe(true);
    expect(event.defaultPrevented).toBe(true);
    expect(resolveLink).toHaveBeenCalledWith(new URL(POST_URL));
    expect(editor.getJSON().content?.[0]?.content?.[0]).toMatchObject({
      type: "text",
      text: POST_URL,
      marks: [{ type: "link", attrs: { href: POST_URL } }],
    });

    await vi.waitFor(() => {
      expect(editor.getJSON().content?.[0]?.content).toEqual([
        {
          type: "mention",
          attrs: {
            id: "post-1",
            text: "Launch plan",
            itemType: "post",
            emoji: "🚀",
            contextLabel: "Product",
          },
        },
        { type: "text", text: " " },
      ]);
    });
  });

  it("does not add a space when content already follows the pasted URL", async () => {
    const { editor, paste } = createEditor(() => Promise.resolve(postMention), "<p>after</p>");
    editor.commands.setTextSelection(1);

    paste(POST_URL);

    await vi.waitFor(() => {
      expect(editor.getJSON().content?.[0]?.content).toEqual([
        {
          type: "mention",
          attrs: {
            id: "post-1",
            text: "Launch plan",
            itemType: "post",
            emoji: "🚀",
            contextLabel: "Product",
          },
        },
        { type: "text", text: "after" },
      ]);
    });
  });

  it("does not add a space when the user types after the URL while it resolves", async () => {
    const resolution = new Promise<ReturnType<typeof makeMentionNode> | undefined>((resolve) => {
      queueMicrotask(() => resolve(postMention));
    });
    const { editor, paste } = createEditor(() => resolution);

    paste(POST_URL);
    editor.commands.insertContent("next");

    await vi.waitFor(() => {
      expect(editor.getJSON().content?.[0]?.content).toEqual([
        {
          type: "mention",
          attrs: {
            id: "post-1",
            text: "Launch plan",
            itemType: "post",
            emoji: "🚀",
            contextLabel: "Product",
          },
        },
        { type: "text", text: "next" },
      ]);
    });
  });

  it("defers a URL the reference paste claims before inserting anything", () => {
    const resolveLink = vi.fn(() => Promise.resolve(postMention));
    const deferToReferences = vi.fn((url: URL) => url.pathname.includes("/conversation/"));
    const { editor, paste } = createEditor(resolveLink, "<p></p>", deferToReferences);

    const { event, handled } = paste(POST_URL);

    expect(handled).toBe(false);
    expect(event.defaultPrevented).toBe(false);
    expect(deferToReferences).toHaveBeenCalledWith(new URL(POST_URL));
    expect(resolveLink).not.toHaveBeenCalled();
    expect(editor.getText()).toBe("");
  });

  it("leaves unrecognized URLs to the normal paste pipeline", () => {
    const resolveLink = vi.fn(() => undefined);
    const { editor, paste } = createEditor(resolveLink);

    const { event, handled } = paste("https://example.com/circles/product");

    expect(handled).toBe(false);
    expect(event.defaultPrevented).toBe(false);
    expect(editor.getText()).toBe("");
  });

  it("keeps the normal link when the target cannot be resolved", async () => {
    const { editor, paste } = createEditor(() => Promise.resolve(undefined));

    paste(POST_URL);

    await vi.waitFor(() => {
      expect(editor.getJSON().content?.[0]?.content?.[0]).toMatchObject({
        type: "text",
        text: POST_URL,
        marks: [{ type: "link", attrs: { href: POST_URL } }],
      });
    });
  });

  it("does not replace a pending link after the user edits it", async () => {
    const resolutionSettled = vi.fn();
    const resolution = new Promise<ReturnType<typeof makeMentionNode> | undefined>((resolve) => {
      queueMicrotask(() => {
        resolve(postMention);
        resolutionSettled();
      });
    });
    const { editor, paste } = createEditor(() => resolution);

    paste(POST_URL);
    editor.commands.insertContentAt({ from: 2, to: 3 }, "X");
    await resolution;

    expect(resolutionSettled).toHaveBeenCalledOnce();
    expect(editor.getJSON().content?.[0]?.content?.[0]?.type).toBe("text");
    expect(editor.getText()).toContain("X");
  });

  it("keeps the paste and async replacement in one undo step", async () => {
    const { editor, paste } = createEditor(() => Promise.resolve(postMention));

    paste(POST_URL);
    await vi.waitFor(() => {
      expect(editor.getJSON().content?.[0]?.content?.[0]?.type).toBe("mention");
    });

    editor.commands.undo();

    expect(editor.getText()).toBe("");
    expect(editor.getJSON().content?.[0]?.content).toBeUndefined();
  });

  it("does not handle a URL pasted over selected text", () => {
    const resolveLink = vi.fn(() => Promise.resolve(postMention));
    const { editor, paste } = createEditor(resolveLink, "<p>selected</p>");
    editor.commands.setTextSelection({ from: 1, to: 9 });

    expect(paste(POST_URL).handled).toBe(false);
    expect(resolveLink).not.toHaveBeenCalled();
  });

  it("does not create mentions where the schema only allows code text", () => {
    const resolveLink = vi.fn(() => Promise.resolve(postMention));
    const { editor, paste } = createEditor(resolveLink, "<pre><code></code></pre>");
    editor.commands.setTextSelection(1);

    expect(paste(POST_URL).handled).toBe(false);
    expect(resolveLink).not.toHaveBeenCalled();
  });

  it("upgrades plain URLs in editors without link marks", async () => {
    const editor = new Editor({
      element: document.createElement("div"),
      extensions: [
        StarterKit.configure({ link: false }),
        Mention().baseNodeCreate(),
        PasteMentionLinks.configure({ resolveLink: () => Promise.resolve(postMention) }),
      ],
    });
    editors.push(editor);

    const event = createPasteEvent(POST_URL);
    const handled =
      editor.view.someProp("handlePaste", (handler) => handler(editor.view, event, Slice.empty)) ??
      false;

    expect(handled).toBe(true);
    await vi.waitFor(() => {
      expect(editor.getJSON().content?.[0]?.content?.[0]?.type).toBe("mention");
    });
  });

  it("replaces an agent conversation URL with its own mention", async () => {
    const resolveLink = vi.fn(() => Promise.resolve(agentConversationMention));
    const { editor, paste } = createEditor(resolveLink);

    const { handled } = paste(AGENT_CONVERSATION_URL);

    expect(handled).toBe(true);
    expect(resolveLink).toHaveBeenCalledWith(new URL(AGENT_CONVERSATION_URL));
    await vi.waitFor(() => {
      expect(editor.getJSON().content?.[0]?.content?.[0]).toEqual({
        type: "mention",
        attrs: {
          id: "conversation-1",
          text: "Replica drift triage",
          itemType: "agentConversation",
          emoji: null,
          contextLabel: null,
        },
      });
    });
  });
});

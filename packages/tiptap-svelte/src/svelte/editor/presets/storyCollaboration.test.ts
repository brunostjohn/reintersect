// @vitest-environment jsdom

import type { JSONContent } from "@tiptap/core";
import type { StoryAwarenessProvider } from "#svelte/editor/editorExtensions/story/types.ts";
import { getBaseExtensions } from "@reintersect/tiptap/isomorphic";
import { STORY_FRAGMENT, STORY_NODE } from "@reintersect/tiptap/isomorphic/story/attrs";
import { Editor, getSchema } from "@tiptap/core";
import {
  absolutePositionToRelativePosition,
  prosemirrorJSONToYXmlFragment,
  ySyncPluginKey,
} from "@tiptap/y-tiptap";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as Y from "yjs";
import { getStoryCollaboration } from "./storyCollaboration";

vi.mock("@reintersect/ui", () => ({
  blobatarPalette: (id: string) => ({ head: id === "member-grace" ? "#10b981" : "#3b82f6" }),
  blobatarAvatarUri: (id: string) => `data:image/svg+xml,blobatar-${id}`,
}));

vi.mock("@reintersect/ui/blobatarPalette", () => ({
  blobatarPalette: (id: string) => ({ head: id === "member-grace" ? "#10b981" : "#3b82f6" }),
  blobatarAvatarUri: (id: string) => `data:image/svg+xml,blobatar-${id}`,
}));

type Listener = (...args: ReadonlyArray<never>) => unknown;

const BASE_EXTENSIONS = getBaseExtensions({ type: "story" });

const AGENT_LABEL = "Reintersect";

const USER = { memberId: "member-ada", name: "Ada Lovelace", avatarUrl: null };

const GRACE = {
  kind: "member",
  memberId: "member-grace",
  name: "Grace Hopper",
  avatarUrl: "https://images.example.com/grace.png",
};

const STORY: JSONContent = {
  type: "doc",
  content: [
    { type: STORY_NODE.title, attrs: { emoji: null }, content: [{ type: "text", text: "Launch" }] },
    { type: "paragraph", content: [{ type: "text", text: "Ship it on Friday." }] },
  ],
};

const localProvider = (ydoc: Y.Doc) => {
  const states = new Map<number, Record<string, unknown>>([[ydoc.clientID, {}]]);
  const listeners = new Map<string, Set<Listener>>();
  const emit = (name: string) => {
    for (const listener of listeners.get(name) ?? []) listener();
  };
  const awareness = {
    states,
    getStates: () => states,
    getLocalState: () => states.get(ydoc.clientID) ?? null,
    setLocalStateField: (field: string, value: unknown) => {
      states.set(ydoc.clientID, { ...states.get(ydoc.clientID), [field]: value });
      emit("change");
      emit("update");
    },
    on: (name: string, listener: Listener) => {
      listeners.set(name, new Set([...(listeners.get(name) ?? []), listener]));
    },
    off: (name: string, listener: Listener) => {
      listeners.get(name)?.delete(listener);
    },
  };
  const provider: StoryAwarenessProvider = { awareness, on: () => undefined, off: () => undefined };
  const setRemote = (clientId: number, state: Record<string, unknown>) => {
    states.set(clientId, state);
    emit("change");
  };

  return { provider, setRemote };
};

const editors: Editor[] = [];

const createCollaborativeEditor = async () => {
  const ydoc = new Y.Doc();
  const { provider, setRemote } = localProvider(ydoc);

  prosemirrorJSONToYXmlFragment(
    getSchema(BASE_EXTENSIONS),
    STORY,
    ydoc.getXmlFragment(STORY_FRAGMENT),
  );

  const editor = new Editor({
    element: document.createElement("div"),
    extensions: [
      ...BASE_EXTENSIONS,
      ...getStoryCollaboration({ document: ydoc, provider, user: USER }),
    ],
  });

  editors.push(editor);
  await vi.waitFor(() =>
    expect(ySyncPluginKey.getState(editor.state)?.binding?.mapping.size).toBeGreaterThan(0),
  );

  const relativeAt = (pos: number) => {
    const { type, binding } = ySyncPluginKey.getState(editor.state);

    return absolutePositionToRelativePosition(pos, type, binding.mapping);
  };
  const selectionAt = (anchor: number, head: number) => ({
    anchor: relativeAt(anchor),
    head: relativeAt(head),
  });
  const cursorAt = (pos: number) => selectionAt(pos, pos);

  return { editor, provider, setRemote, cursorAt, selectionAt };
};

const paragraphText = (editor: Editor) => {
  const title = editor.state.doc.firstChild?.nodeSize ?? 0;

  return (offset: number) => title + 1 + offset;
};

afterEach(() => {
  for (const editor of editors.splice(0)) {
    editor.destroy();
  }
});

describe("getStoryCollaboration", () => {
  it("binds the story fragment of the document", async () => {
    const { editor } = await createCollaborativeEditor();

    expect(editor.getText()).toContain("Ship it on Friday.");
    expect(editor.state.doc.firstChild?.type.name).toBe(STORY_NODE.title);
  });

  it("publishes the member with their avatar colour", async () => {
    const { provider } = await createCollaborativeEditor();

    expect(provider.awareness.getLocalState()?.user).toEqual({
      kind: "member",
      memberId: "member-ada",
      name: "Ada Lovelace",
      avatarUrl: null,
      color: "#3b82f6",
    });
  });

  it("draws remote member and agent carets, including inside the title", async () => {
    const { editor, setRemote, cursorAt } = await createCollaborativeEditor();

    setRemote(101, { user: GRACE, cursor: cursorAt(4) });
    setRemote(102, {
      user: { kind: "agent", writing: true },
      cursor: cursorAt(editor.state.doc.content.size - 1),
    });

    const memberCaret = await vi.waitFor(() => {
      const caret = editor.view.dom.querySelector<HTMLElement>(
        'h1 .story-caret[data-story-caret="member"]',
      );

      expect(caret).not.toBeNull();

      return caret;
    });
    const agentCaret = editor.view.dom.querySelector<HTMLElement>(
      'p .story-caret[data-story-caret="agent"]',
    );

    expect(memberCaret?.textContent).toContain("Grace Hopper");
    expect(memberCaret?.style.getPropertyValue("--story-caret-color")).toBe("#10b981");
    expect(memberCaret?.querySelector("img")?.getAttribute("src")).toBe(GRACE.avatarUrl);
    expect(agentCaret?.textContent).toContain(AGENT_LABEL);
    expect(agentCaret?.querySelector("svg")).not.toBeNull();
    expect(agentCaret?.hasAttribute("data-story-caret-writing")).toBe(true);
  });

  it("tints a remote member's selection in their colour, whichever way they dragged", async () => {
    const { editor, setRemote, selectionAt } = await createCollaborativeEditor();
    const at = paragraphText(editor);

    setRemote(103, { user: GRACE, cursor: selectionAt(at(7), at(5)) });

    const tinted = await vi.waitFor(() => {
      const spans = editor.view.dom.querySelectorAll<HTMLElement>(
        'p .story-caret-selection[data-story-caret="member"]',
      );

      expect(spans.length).toBeGreaterThan(0);

      return [...spans];
    });

    expect(tinted.map((span) => span.textContent).join("")).toBe("it");
    expect(tinted[0]?.style.getPropertyValue("--story-caret-color")).toBe("#10b981");
    expect(
      editor.view.dom.querySelector('p .story-caret[data-story-caret="member"]'),
    ).not.toBeNull();
  });

  it("paints no selection for a collapsed remote caret", async () => {
    const { editor, setRemote, cursorAt } = await createCollaborativeEditor();

    setRemote(104, { user: GRACE, cursor: cursorAt(paragraphText(editor)(5)) });

    await vi.waitFor(() =>
      expect(
        editor.view.dom.querySelector('p .story-caret[data-story-caret="member"]'),
      ).not.toBeNull(),
    );

    expect(editor.view.dom.querySelector(".story-caret-selection")).toBeNull();
  });

  it("adds no nodes, marks or attributes to the story schema", () => {
    const ydoc = new Y.Doc();
    const { provider } = localProvider(ydoc);
    const collaborative = getSchema([
      ...BASE_EXTENSIONS,
      ...getStoryCollaboration({ document: ydoc, provider, user: USER }),
    ]);
    const base = getSchema(BASE_EXTENSIONS);

    expect(Object.keys(collaborative.nodes)).toEqual(Object.keys(base.nodes));
    expect(Object.keys(collaborative.marks)).toEqual(Object.keys(base.marks));
  });
});

// @vitest-environment jsdom

import type { Editor, JSONContent } from "@tiptap/core";
import { m } from "@reintersect/copy/messages";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it } from "vitest";
import {
  createStoryEditor,
  paragraph,
  storyDocument,
} from "#svelte/editor/editorExtensions/story/storyEditorFixtures.ts";
import { StoryOffstage } from "#svelte/editor/editorExtensions/story/storyOffstage.ts";
import StoryEndSpace from "./StoryEndSpace.svelte";

const HINT = m.editor_stories_body_placeholder();

const text = (value: string): JSONContent => ({ type: "text", text: value });

const EMPTY = storyDocument();

const WRITTEN = storyDocument(paragraph(text("Body")));

const OPENED = storyDocument(paragraph());

const editors: Editor[] = [];

const mounted: Array<ReturnType<typeof mount>> = [];

const render = (content: JSONContent, editor: Editor | null = null) => {
  mounted.push(mount(StoryEndSpace, { target: document.body, props: { content, editor } }));
  flushSync();

  return document.body.querySelector<HTMLElement>("[data-story-end]");
};

const liveEditor = (content: JSONContent) => {
  const editor = createStoryEditor({ content, extensions: [StoryOffstage] });

  editors.push(editor);

  return editor;
};

const pressAt = (end: HTMLElement | null) =>
  end?.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0 }));

const settle = async () => {
  await Promise.resolve();
  flushSync();
};

afterEach(async () => {
  await Promise.all(mounted.splice(0).map((component) => unmount(component)));
  for (const editor of editors.splice(0)) {
    editor.destroy();
  }
  document.body.replaceChildren();
});

describe("StoryEndSpace", () => {
  it("paints the writing area with the hint for a story with nothing written", () => {
    const end = render(EMPTY);

    expect(end?.dataset.storyEnd).toBe("empty");
    expect(end?.textContent?.trim()).toBe(HINT);
    expect(end?.classList.contains("cursor-text")).toBe(false);
  });

  it("is a short quiet gap once anything is written", () => {
    const end = render(WRITTEN);

    expect(end?.dataset.storyEnd).toBe("written");
    expect(end?.textContent?.trim()).toBe("");
  });

  it("leaves the hint to a trailing empty paragraph", () => {
    const end = render(OPENED);

    expect(end?.dataset.storyEnd).toBe("empty");
    expect(end?.textContent?.trim()).toBe("");
  });

  it("follows the live editor and opens a line on mousedown", async () => {
    const editor = liveEditor(EMPTY);
    const end = render(EMPTY, editor);

    expect(end?.classList.contains("cursor-text")).toBe(true);

    pressAt(end);
    await settle();

    expect(editor.state.doc.child(1).type.name).toBe("paragraph");
    expect(end?.dataset.storyEnd).toBe("empty");
    expect(end?.textContent?.trim()).toBe("");

    editor.commands.insertContent("Hello");
    await settle();

    expect(end?.dataset.storyEnd).toBe("written");
  });

  it("leaves the story alone for readers who can't edit", () => {
    const editor = liveEditor(EMPTY);

    editor.setEditable(false);

    const end = render(EMPTY, editor);

    pressAt(end);

    expect(editor.state.doc.childCount).toBe(1);
    expect(end?.classList.contains("cursor-text")).toBe(false);
  });
});

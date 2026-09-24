// @vitest-environment jsdom

import type { ImageLinkAdapter } from "#svelte/nodes/image/types.ts";
import { Image as ImageNode } from "@reintersect/tiptap/isomorphic";
import { Editor } from "@tiptap/core";
import { Slice } from "@tiptap/pm/model";
import { Plugin } from "@tiptap/pm/state";
import { StarterKit } from "@tiptap/starter-kit";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getDocStatus } from "#svelte/editor/docStatus.ts";
import { parseImageLink } from "#svelte/nodes/image/pasteLinks.ts";
import { PasteImageLinks } from "./pasteImageLinks";

const URL = "https://example.com/cat.gif?size=large";
const editors: Editor[] = [];
const images: HTMLImageElement[] = [];

beforeEach(() => {
  vi.stubGlobal(
    "Image",
    vi.fn(function ImageMock() {
      const image = document.createElement("img");
      images.push(image);
      return image;
    }),
  );
});

afterEach(() => {
  editors.splice(0).forEach((editor) => {
    editor.destroy();
  });
  images.splice(0);
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const setup = (adapter?: ImageLinkAdapter, content = "<p></p>") => {
  const editor = new Editor({
    element: document.createElement("div"),
    content,
    extensions: [StarterKit, ImageNode, PasteImageLinks.configure({ adapter })],
  });
  editors.push(editor);
  editor.commands.setTextSelection(editor.state.doc.resolve(0).nodeAfter?.isTextblock ? 1 : 2);

  const paste = (text = URL, html = "") => {
    const event = new Event("paste", { cancelable: true });
    Object.defineProperty(event, "clipboardData", {
      value: { getData: (type: string) => ({ "text/plain": text, "text/html": html })[type] ?? "" },
    });
    return (
      editor.view.someProp("handlePaste", (handler) =>
        handler(editor.view, event as ClipboardEvent, Slice.empty),
      ) ?? false
    );
  };
  return { editor, paste };
};

const settleImage = async (success = true) => {
  await vi.waitFor(() => expect(images).toHaveLength(1));
  images[0].dispatchEvent(new Event(success ? "load" : "error"));
  await Promise.resolve();
  await Promise.resolve();
};

describe("image link paste", () => {
  it.each(["untouched", "wheel", "typing"])(
    "follows delayed GIF sizing only for an untouched paste: %s",
    async (interaction) => {
      const frames: FrameRequestCallback[] = [];
      const frame = vi.spyOn(window, "requestAnimationFrame").mockImplementation((callback) => {
        frames.push(callback);
        return frames.length;
      });
      const { editor, paste } = setup({ resolveGif: async () => URL });
      const scroll = vi.fn(() => true);
      editor.setOptions({ editorProps: { handleScrollToSelection: scroll } });
      document.body.append(editor.view.dom);
      editor.view.dom.focus();
      paste("https://klipy.com/gifs/cat");
      frames.splice(0).forEach((callback) => {
        callback(0);
      });
      expect(scroll).toHaveBeenCalledTimes(1);
      if (interaction === "wheel") document.dispatchEvent(new Event("wheel"));
      if (interaction === "typing") editor.commands.insertContent("more text");
      scroll.mockClear();
      await settleImage();
      frames.splice(0).forEach((callback) => {
        callback(0);
      });
      expect(scroll).toHaveBeenCalledTimes(interaction === "untouched" ? 1 : 0);
      frame.mockRestore();
      editor.view.dom.remove();
    },
  );

  it("keeps GIF resolution alive across plugin updates and cancels on editor destruction", async () => {
    const resolveGif = vi.fn<ImageLinkAdapter["resolveGif"]>(async () => URL);
    const { editor, paste } = setup({ resolveGif });
    editor.registerPlugin(new Plugin({}));
    paste("https://klipy.com/gifs/cat");
    await Promise.resolve();
    const [, signal] = resolveGif.mock.calls[0];
    expect(signal.aborted).toBe(false);
    editor.registerPlugin(new Plugin({}));
    expect(signal.aborted).toBe(false);
    await settleImage();
    expect(editor.getJSON().content?.[0]?.type).toBe("image");
    editor.destroy();
    expect(signal.aborted).toBe(true);
  });

  it("inserts immediately, leaves a typing position, and preserves the original GIF URL", async () => {
    const onOutcome = vi.fn();
    const { editor, paste } = setup({ resolveGif: vi.fn(), onOutcome });
    expect(paste()).toBe(true);
    expect(editor.getJSON().content?.[0]).toMatchObject({
      type: "mediaPlaceholder",
      attrs: { url: URL },
    });
    expect(getDocStatus(editor.state.doc).ready).toBe(false);
    expect(editor.state.selection.$from.parent.type.name).toBe("paragraph");
    editor.commands.insertContent("after");
    await settleImage();
    expect(editor.getText()).toContain("after");
    expect(onOutcome).toHaveBeenCalledWith({ source: "direct", result: "inserted" });
  });

  it.each([URL, "https://klipy.com/gifs/cat"])(
    "blocks submission until %s settles",
    async (url) => {
      const { editor, paste } = setup({ resolveGif: async () => URL });
      paste(url);
      expect(getDocStatus(editor.state.doc).ready).toBe(false);
      await settleImage();
      expect(getDocStatus(editor.state.doc).ready).toBe(true);
      expect(editor.getJSON().content?.[0]?.type).toBe("image");
    },
  );

  it("keeps typing after a provider link when it becomes an image", async () => {
    const pending = Promise.withResolvers<string | null>();
    const { editor, paste } = setup({ resolveGif: () => pending.promise });
    paste("https://klipy.com/gifs/cat");
    editor.commands.insertContent("after");
    pending.resolve(URL);
    await settleImage();
    editor.commands.insertContent(" more");
    expect(editor.getJSON().content?.[0]?.type).toBe("image");
    expect(editor.getText()).toContain("after more");
  });

  it("shows immediate GIF loading feedback and keeps typing after the resolved GIF", async () => {
    const { editor, paste } = setup({ resolveGif: async () => URL });
    paste("https://klipy.com/gifs/cat");
    expect(editor.view.dom.querySelector('[aria-label="Loading media"]')).not.toBeNull();
    await settleImage();
    expect(editor.state.selection.$from.parent.type.name).toBe("paragraph");
    editor.commands.insertContent("after");
    expect(editor.getJSON().content?.[0]?.type).toBe("image");
    expect(editor.getText()).toContain("after");
  });

  it("restores a failed image as the original clickable link without losing later text", async () => {
    const { editor, paste } = setup();
    paste();
    editor.commands.insertContent("after");
    await settleImage(false);
    expect(editor.getJSON().content?.[0]).toMatchObject({
      type: "paragraph",
      content: [{ type: "text", text: URL, marks: [{ type: "link", attrs: { href: URL } }] }],
    });
    expect(editor.getText()).toContain("after");
  });

  it.each(["tenor", "klipy"])(
    "preserves the %s link while resolving and then inserts the loaded image",
    async (provider) => {
      const pending = Promise.withResolvers<string | null>();
      const { editor, paste } = setup({ resolveGif: () => pending.promise });
      const url =
        provider === "tenor" ? "https://tenor.com/view/cat-gif-123" : "https://klipy.com/gifs/cat";
      expect(paste(url)).toBe(true);
      expect(editor.getJSON().content?.[0]).toMatchObject({
        type: "mediaPlaceholder",
        attrs: { url },
      });
      pending.resolve(URL);
      await settleImage();
      expect(editor.getJSON().content?.[0]).toMatchObject({ type: "image", attrs: { src: URL } });
    },
  );

  it("does not restore deleted content after a delayed resolution", async () => {
    const pending = Promise.withResolvers<string | null>();
    const onOutcome = vi.fn();
    const { editor, paste } = setup({ resolveGif: () => pending.promise, onOutcome });
    paste("https://klipy.com/gifs/cat");
    await Promise.resolve();
    editor.commands.clearContent();
    editor.commands.insertContent("replacement");
    pending.resolve(URL);
    await settleImage();
    expect(editor.getText()).toBe("replacement");
    expect(onOutcome).not.toHaveBeenCalled();
  });

  it("preserves replacement text instead of resurrecting a deleted pending block", async () => {
    const pending = Promise.withResolvers<string | null>();
    const { editor, paste } = setup({ resolveGif: () => pending.promise });
    paste("https://klipy.com/gifs/cat");
    await Promise.resolve();
    editor.commands.insertContentAt({ from: 0, to: 1 }, "EDIT");
    pending.resolve(URL);
    await settleImage();
    expect(editor.getText()).toContain("EDIT");
    expect(editor.getHTML()).not.toContain("<img");
  });

  it("does not resurrect an image after undo", async () => {
    const { editor, paste } = setup();
    paste();
    editor.commands.undo();
    await Promise.resolve();
    await Promise.resolve();
    expect(editor.getHTML()).not.toContain("<img");
  });

  it("keeps undo working after provider conversion", async () => {
    const { editor, paste } = setup({ resolveGif: () => Promise.resolve(URL) });
    paste("https://klipy.com/gifs/cat");
    await settleImage();
    editor.commands.undo();
    expect(editor.getHTML()).not.toContain("<img");
    expect(editor.getText()).toBe("");
    editor.commands.redo();
    expect(editor.getJSON().content?.[0]?.type).toBe("image");
  });

  it("falls back when a provider rejects and contains analytics failures", async () => {
    const { editor, paste } = setup({
      resolveGif: () => Promise.reject(new Error("offline")),
      onOutcome: () => {
        throw new Error("analytics");
      },
    });
    paste("https://klipy.com/gifs/cat");
    await vi.waitFor(() => expect(getDocStatus(editor.state.doc).ready).toBe(true));
    expect(editor.getHTML()).toContain("href=");
  });

  it("falls back after an image load timeout", async () => {
    vi.useFakeTimers();
    const { editor, paste } = setup();
    paste();
    await Promise.resolve();
    await vi.advanceTimersByTimeAsync(8000);
    expect(editor.getText().trim()).toBe(URL);
    expect(editor.view.dom.querySelector('[role="status"]')?.textContent).toBe(
      "Preview unavailable",
    );
  });

  it("undo removes a failed paste and redo restores only the fallback URL", async () => {
    const { editor, paste } = setup();
    paste();
    await settleImage(false);
    expect(getDocStatus(editor.state.doc).ready).toBe(true);
    editor.commands.undo();
    expect(editor.getText()).toBe("");
    expect(editor.getHTML()).not.toContain("<img");
    editor.commands.redo();
    expect(editor.getText().trim()).toBe(URL);
    expect(editor.getHTML()).not.toContain("data-media-placeholder");
  });

  it("keeps later typing as a separate undo step across delayed resolution", async () => {
    const { editor, paste } = setup({ resolveGif: async () => URL });
    paste("https://klipy.com/gifs/cat");
    editor.commands.insertContent("later typing");
    await settleImage();
    editor.commands.undo();
    expect(editor.getText().trim()).toBe("");
    expect(editor.getJSON().content?.[0]?.type).toBe("image");
    editor.commands.undo();
    expect(editor.getHTML()).not.toContain("<img");
  });

  it("resolves a restored pending draft instead of leaving submission blocked", async () => {
    const { editor } = setup(
      undefined,
      `<span data-media-placeholder="">${URL}</span><p>draft</p>`,
    );
    expect(getDocStatus(editor.state.doc).ready).toBe(false);
    await settleImage();
    expect(getDocStatus(editor.state.doc).ready).toBe(true);
    expect(editor.getText()).toContain("draft");
    expect(editor.getJSON().content?.[0]?.type).toBe("image");
  });

  it("resolves every copy of the same immutable pending node", async () => {
    const { editor, paste } = setup();
    paste();
    const pending = editor.state.doc.child(0);
    editor.view.dispatch(editor.state.tr.insert(editor.state.doc.content.size, pending));
    await settleImage();
    expect(editor.getJSON().content?.filter((node) => node.type === "image")).toHaveLength(2);
    expect(getDocStatus(editor.state.doc).ready).toBe(true);
  });

  it("resumes an undone pending paste when redone", async () => {
    const { editor, paste } = setup();
    paste();
    editor.commands.undo();
    await Promise.resolve();
    editor.commands.redo();
    expect(getDocStatus(editor.state.doc).ready).toBe(false);
    await settleImage();
    expect(getDocStatus(editor.state.doc).ready).toBe(true);
  });

  it("keeps the failure hint at the first link when copied placeholders resolve together", async () => {
    vi.useFakeTimers();
    const resolution = Promise.withResolvers<string | null>();
    const { editor, paste } = setup({ resolveGif: () => resolution.promise });
    const url = "https://klipy.com/gifs/unavailable";
    paste(url);
    const pending = editor.state.doc.child(0);
    editor.view.dispatch(editor.state.tr.insert(editor.state.doc.content.size, pending));
    resolution.resolve(null);
    await vi.advanceTimersByTimeAsync(0);

    const links = editor.view.dom.querySelectorAll("a");
    const hint = editor.view.dom.querySelector('[role="status"]');
    expect(links).toHaveLength(2);
    expect(hint?.textContent).toBe("Preview unavailable");
    expect(links[0].nextSibling).toBe(hint);
    expect(links[1].parentElement?.querySelector('[role="status"]')).toBeNull();
    expect(getDocStatus(editor.state.doc).ready).toBe(true);
  });

  it("restores an unavailable GIF link with a temporary hint without interrupting typing", async () => {
    vi.useFakeTimers();
    const pending = Promise.withResolvers<string | null>();
    const { editor, paste } = setup({ resolveGif: () => pending.promise });
    const url = "https://klipy.com/gifs/chanelle-moon-1-123";
    paste(url);
    editor.commands.insertContent(" after");
    const cursorOffset = editor.state.selection.$from.parentOffset;
    pending.resolve(null);
    await vi.advanceTimersByTimeAsync(0);
    expect(editor.view.dom.querySelector('[aria-label="Loading media"]')).toBeNull();
    expect(editor.view.dom.querySelector('[role="status"]')?.textContent).toBe(
      "Preview unavailable",
    );
    expect(editor.getHTML()).toContain(`href="${url}"`);
    expect(editor.getText()).toBe(`${url}\n\n after`);
    expect(editor.state.selection.$from.parentOffset).toBe(cursorOffset);
    editor.commands.insertContent(" more");
    expect(editor.getText()).toBe(`${url}\n\n after more`);
    expect(editor.getHTML()).not.toContain("Preview unavailable");
    await vi.advanceTimersByTimeAsync(4000);
    expect(editor.view.dom.querySelector('[role="status"]')).toBeNull();
    expect(editor.getText()).toBe(`${url}\n\n after more`);
  });

  it("leaves sentences, code, rich HTML, and plain-text paste alone", () => {
    const { editor, paste } = setup();
    expect(paste(`look ${URL}`)).toBe(false);
    expect(paste(URL, `<p>caption<img src="${URL}"></p>`)).toBe(false);
    editor.view.someProp("handleKeyDown", (handler) =>
      handler(
        editor.view,
        new KeyboardEvent("keydown", { key: "v", shiftKey: true, ctrlKey: true }),
      ),
    );
    expect(paste()).toBe(false);
    const inline = setup();
    inline.editor.commands.toggleCode();
    expect(inline.paste()).toBe(false);
    const code = setup(undefined, "<pre><code></code></pre>");
    expect(code.paste()).toBe(false);
  });
});

describe("image URL recognition", () => {
  it.each([
    "https://example.com/a.PNG?x=1",
    "https://media.tenor.com/a/cat.gif",
    "https://media.klipy.com/a/cat.webp",
  ])("recognizes direct media %s", (url) => expect(parseImageLink(url)?.src).toBe(url));
  it("recognizes short Tenor share links", () => {
    expect(parseImageLink("https://tenor.com/bAbCd.gif")).toEqual({
      source: "tenor",
      src: undefined,
    });
  });
  it("maps Giphy share links to their original GIF", () => {
    expect(parseImageLink("https://giphy.com/gifs/cat-YsTs5ltWtEhnq")).toEqual({
      source: "giphy",
      src: "https://media.giphy.com/media/YsTs5ltWtEhnq/giphy.gif",
    });
  });
  it.each([
    "javascript:alert(1)",
    "https://user:secret@example.com/a.gif",
    "https://klipy.com.evil.test/gifs/cat",
    "https://example.com/a.gif/more",
    "https://example.com/page",
    "https://giphy.com/search/cats",
  ])("rejects %s", (url) => expect(parseImageLink(url)).toBeUndefined());
});

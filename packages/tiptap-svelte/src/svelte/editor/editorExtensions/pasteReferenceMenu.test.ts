/// <reference lib="es2024.promise" />
// @vitest-environment jsdom

import type { ExternalReferenceDetails } from "@reintersect/effect/schema";
import type {
  IntegrationInsertTarget,
  IntegrationReferencePlacement,
} from "#svelte/editor/suggestions/slashMenu/integration/types.ts";
import type {
  ExternalReferenceAdapter,
  IntegrationReferencePasteAdapter,
  ResolvedCallShare,
} from "#svelte/nodes/externalReference/index.ts";
import type { SendSurface } from "./sendBehaviorContext";
import { parseReintersectReferenceUrl } from "@reintersect/effect/schema/externalReferences";
import {
  EditorIdExtension,
  ExternalReference,
  Mention,
  MentionIdSchema,
  makeMentionNode,
  ReferenceBlock,
} from "@reintersect/tiptap/isomorphic";
import { Editor } from "@tiptap/core";
import { Link } from "@tiptap/extension-link";
import { Slice } from "@tiptap/pm/model";
import { StarterKit } from "@tiptap/starter-kit";
import { flushSync } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PasteExternalReferenceLinks } from "./pasteExternalReferenceLinks";
import { PasteMentionLinks } from "./pasteMentionLinks";
import { PasteReferenceMenu } from "./pasteReferenceMenu";
import { sendBehavior } from "./sendBehavior";
import { SEND_BEHAVIOR_CONTEXT_KEY } from "./sendBehaviorContext";
import { useSuggestionState } from "./suggestionState.svelte";

const uiStubs = vi.hoisted(() => {
  const create = async () => {
    const { referenceUiStub } = await import(
      "#svelte/nodes/externalReference/__test__/referenceUiStub.ts"
    );

    return {
      ...(await referenceUiStub(() => false)),
      COMPACT_MENU_CONTENT_CLASS: "compact-menu",
      IsPhone: class IsPhone {
        current = false;
      },
    };
  };
  const cache: { stubs?: Promise<Awaited<ReturnType<typeof create>>> } = {};

  return () => (cache.stubs ??= Promise.resolve(create()));
});

vi.mock("@reintersect/ui", () => uiStubs());
vi.mock("@reintersect/ui/isMobile", async (importOriginal) => {
  const { IsPhone, useIsPhone } = await uiStubs();

  return { ...(await importOriginal<Record<string, unknown>>()), IsPhone, useIsPhone };
});
vi.mock("@reintersect/ui/utils", async (importOriginal) => {
  const { cn, mergeProps } = await uiStubs();

  return { ...(await importOriginal<Record<string, unknown>>()), cn, mergeProps };
});
vi.mock("@reintersect/ui/useTimestamp", async (importOriginal) => {
  const { useTimestamp } = await uiStubs();

  return { ...(await importOriginal<Record<string, unknown>>()), useTimestamp };
});
vi.mock("@reintersect/ui/components/FacehashAvatar", async () => ({
  default: (await uiStubs()).FacehashAvatar,
}));
vi.mock("@reintersect/ui/components/Skeleton", async () => ({
  default: (await uiStubs()).Skeleton,
}));
vi.mock("@reintersect/ui/components/Drawer", async () => (await uiStubs()).Drawer);
vi.mock("@reintersect/ui/components/Popover", async () => (await uiStubs()).Popover);

vi.mock("@floating-ui/dom", () => ({
  autoUpdate: () => () => undefined,
  computePosition: () => Promise.resolve({ strategy: "fixed", x: 0, y: 0 }),
  flip: () => undefined,
  offset: () => undefined,
  shift: () => undefined,
  size: () => undefined,
}));

vi.mock("#svelte/nodes/externalReference/ReferenceGlyph.svelte", async () => ({
  default: (await import("#svelte/nodes/externalReference/Primitive.test.svelte")).default,
}));

vi.mock("#svelte/nodes/externalReference/useConnectorReference.svelte.ts", () => ({
  useConnectorReference: () => ({ status: "loading", recordTitle: undefined, details: undefined }),
}));

const EXTERNAL_REFERENCE_ADAPTER_KEY = Symbol.for("@reintersect/tiptap/external-reference-adapter");
const WEB_URL = "https://example.com/articles/links";
const YOUTUBE_URL = "https://www.youtube.com/watch?v=aqz-KE-bpKQ";
const LINEAR_URL = "https://linear.app/acme/issue/REI-123";
const CONVERSATION_URL = "https://app.reintersect.com/circles/product/conversation/post-1";
const MESSAGE_URL = "https://app.reintersect.com/circles/product#chat-message-1";
const MESSAGE_DETAILS: ExternalReferenceDetails = {
  provider: "reintersect",
  kind: "message",
  access: "full",
  identifier: "message-1",
  url: MESSAGE_URL,
  title: "Source-only message prose",
  description: null,
  circleId: "circle-1",
  circleName: "Source-only circle",
  circleSlug: "product",
  circleEmoji: null,
  authorMemberId: "member-1",
  authorName: "Source-only author",
  createdAt: "2026-10-16T12:00:00.000Z",
};
const PERSON_URL = "https://app.reintersect.com/people/person-1";
const NOTE_ID = "3f0a8b6e-2c91-4d55-9a17-6b2e5d3c8f40";
const SHARE_URL = `https://notes.granola.ai/t/${NOTE_ID}`;
const RECAP_URL = `${CONVERSATION_URL}/call/call-1/summary`;
const RECAP_SHARE_URL =
  "https://shared.reintersect.com/call/N01MfVlgN4haVNtZwBffueq9_ERHNfz5iSJj7NRlVU6";

const sharedCall: ResolvedCallShare = {
  details: {
    provider: "reintersect",
    kind: "call",
    access: "full",
    identifier: "call-1",
    url: `${RECAP_URL}?segment=12`,
    title: "Pricing review",
    description: null,
    postId: "post-1",
    circleId: "circle-1",
  },
  timelineOriginMs: 1_790_000_000_000,
};

const linearIssue: ExternalReferenceDetails = {
  provider: "linear",
  identifier: "REI-123",
  url: LINEAR_URL,
  title: "Fix retries",
  description: null,
  status: null,
  assignee: null,
  priority: null,
  project: null,
  statusType: null,
  statusColor: null,
  priorityValue: null,
  teamName: null,
  updatedAt: null,
};

const granolaNote = {
  provider: "granola",
  identifier: NOTE_ID,
  url: `https://notes.granola.ai/d/${NOTE_ID}`,
  title: "Weekly sync",
  description: null,
} satisfies ExternalReferenceDetails;

const personMention = makeMentionNode({
  id: MentionIdSchema.make("person-1"),
  itemType: "person",
  text: "Ada Lovelace",
});

const editors: Editor[] = [];

const setup = (
  content = "<p></p>",
  host: Partial<ExternalReferenceAdapter> = {},
  surface: SendSurface = "comments",
  extraContexts: ReadonlyArray<readonly [unknown, unknown]> = [],
) => {
  const pending = Promise.withResolvers<ExternalReferenceDetails>();
  const onSend = vi.fn();
  const adapter: ExternalReferenceAdapter = {
    onReferenceInserted: vi.fn(),
    resolve: vi.fn(() => pending.promise),
    scopeKey: () => "workspace-1",
    settingsHref: () => undefined,
    accountSettingsHref: () => undefined,
    parseAppUrl: (url) => parseReintersectReferenceUrl(url.href),
    ...host,
  };
  const contexts = new Map<unknown, unknown>([
    [EXTERNAL_REFERENCE_ADAPTER_KEY, adapter],
    [SEND_BEHAVIOR_CONTEXT_KEY, { sendsOnEnter: () => true }],
    ...extraContexts,
  ]);
  const editorId = `paste-reference-${editors.length}`;
  const editor = new Editor({
    content,
    element: document.body.appendChild(document.createElement("div")),
    extensions: [
      StarterKit.configure({ link: false }),
      Link,
      Mention().baseNodeCreate(),
      ExternalReference().baseNodeCreate(),
      ReferenceBlock().baseNodeCreate(),
      EditorIdExtension.configure({ editorId }),
      PasteReferenceMenu.configure({ contexts }),
      PasteExternalReferenceLinks.configure({ adapter, urls: false }),
      PasteMentionLinks.configure({
        resolveLink: (url) =>
          url.href === PERSON_URL ? Promise.resolve(personMention) : undefined,
        deferToReferences: (url) => adapter.parseAppUrl?.(url) !== undefined,
      }),
      sendBehavior.configure({ contexts, surface, onSend }),
    ],
  });
  editors.push(editor);

  const pasteEventOf = (text: string) => {
    const event = new Event("paste", { bubbles: true, cancelable: true });
    Object.defineProperty(event, "clipboardData", {
      value: { getData: (type: string) => (type === "text/plain" ? text : "") },
    });

    return event as ClipboardEvent;
  };

  const paste = (text: string) => {
    const event = pasteEventOf(text);
    const handled = editor.view.someProp("handlePaste", (handler) =>
      handler(editor.view, event, Slice.empty),
    );
    flushSync();
    return handled ?? false;
  };

  const pasteIntoView = (text: string) => {
    editor.view.dom.dispatchEvent(pasteEventOf(text));
    flushSync();
  };

  const press = (key: string, modifiers: KeyboardEventInit = {}) => {
    editor.view.dom.dispatchEvent(
      new KeyboardEvent("keydown", { bubbles: true, cancelable: true, key, ...modifiers }),
    );
    flushSync();
  };

  const typeText = (text: string) => {
    [...text].forEach((character) => {
      press(character);
      editor.view.dispatch(editor.state.tr.insertText(character));
      flushSync();
    });
  };

  const compose = (phase: "compositionstart" | "compositionend") => {
    editor.view.dom.dispatchEvent(new CompositionEvent(phase, { bubbles: true }));
    flushSync();
  };

  const settle = async (details?: ExternalReferenceDetails) => {
    if (details) pending.resolve(details);
    else pending.reject(new Error("Unavailable"));
    await pending.promise.catch(() => undefined);
    await Promise.resolve();
    flushSync();
  };

  return {
    adapter,
    editor,
    onSend,
    paste,
    pasteIntoView,
    press,
    typeText,
    compose,
    settle,
    menu: () => document.querySelector('[data-testid="reference-paste-menu"]'),
    isRegisteredOpen: () => useSuggestionState().checkOpen(`${editorId}-referencepaste`),
    inline: () => editor.getJSON().content?.[0]?.content,
  };
};

const linked = (href: string) => ({
  type: "text",
  text: href,
  marks: [{ type: "link", attrs: expect.objectContaining({ href }) }],
});

const chipFor = (url: string) =>
  expect.objectContaining({
    type: "externalReference",
    attrs: expect.objectContaining({ url }),
  });

const typed = (text: string) => ({ type: "text", text });

const nextTask = () => new Promise((resolve) => setTimeout(resolve, 0));

afterEach(() => {
  editors.splice(0).forEach((editor) => {
    editor.destroy();
  });
  document.body.replaceChildren();
});

describe("reference paste menu", () => {
  it("links a single URL and opens the menu", () => {
    const { isRegisteredOpen, inline, menu, paste } = setup();

    expect(paste(WEB_URL)).toBe(true);

    expect(inline()).toEqual([linked(WEB_URL)]);
    expect(menu()).not.toBeNull();
    expect(isRegisteredOpen()).toBe(true);
  });

  it.each([`read ${WEB_URL}`, `${WEB_URL} ${LINEAR_URL}`])(
    "leaves %s to the default paste",
    (text) => {
      const { inline, menu, paste } = setup();

      expect(paste(text)).toBe(false);
      expect(inline()).toBeUndefined();
      expect(menu()).toBeNull();
    },
  );

  it("stays closed inside code", () => {
    const { editor, menu, paste } = setup("<pre><code></code></pre>");
    editor.commands.setTextSelection(1);

    expect(paste(WEB_URL)).toBe(false);
    expect(menu()).toBeNull();
  });

  it("stays closed when the paste replaces a selection", () => {
    const { editor, menu, paste } = setup("<p>selected</p>");
    editor.commands.setTextSelection({ from: 1, to: 9 });

    expect(paste(WEB_URL)).toBe(false);
    expect(menu()).toBeNull();
  });

  it("turns the link into a chip on Enter and swaps the title in after resolve", async () => {
    const { adapter, inline, menu, paste, press, settle } = setup();
    paste(LINEAR_URL);

    press("Enter");

    expect(menu()).toBeNull();
    expect(inline()?.[0]).toMatchObject({
      type: "externalReference",
      attrs: { provider: "linear", identifier: "REI-123", url: LINEAR_URL, title: null },
    });
    expect(adapter.onReferenceInserted).toHaveBeenCalledExactlyOnceWith({
      provider: "linear",
      source: "paste_url",
      display: "chip",
      method: "keyboard",
      url: LINEAR_URL,
    });

    await settle(linearIssue);

    expect(inline()?.[0]).toMatchObject({
      attrs: { title: expect.stringContaining("Fix retries") },
    });
  });

  it("turns the link into a block on ArrowDown then Enter", () => {
    const { editor, paste, press } = setup();
    paste(WEB_URL);

    press("ArrowDown");
    press("Enter");

    expect(editor.getJSON().content?.[0]).toMatchObject({
      type: "referenceBlock",
      attrs: { provider: "web", url: WEB_URL },
    });
  });

  it("keeps the link on Escape, and typing after it leaves it a link", () => {
    const { adapter, inline, isRegisteredOpen, menu, paste, press, typeText } = setup();
    paste(WEB_URL);

    press("Escape");
    typeText("x");

    expect(menu()).toBeNull();
    expect(isRegisteredOpen()).toBe(false);
    expect(inline()).toEqual([linked(WEB_URL), typed("x")]);
    expect(adapter.onReferenceInserted).toHaveBeenCalledExactlyOnceWith({
      provider: "web",
      source: "paste_url",
      display: "link",
      method: "escape",
      url: WEB_URL,
    });
  });

  it("lands the chip on Space with one space after it", () => {
    const { adapter, editor, inline, isRegisteredOpen, menu, paste, typeText } = setup();
    paste(WEB_URL);

    typeText(" ");

    expect(menu()).toBeNull();
    expect(isRegisteredOpen()).toBe(false);
    expect(inline()).toEqual([chipFor(WEB_URL), typed(" ")]);
    expect(editor.state.selection.from).toBe(3);
    expect(adapter.onReferenceInserted).toHaveBeenCalledExactlyOnceWith({
      provider: "web",
      source: "paste_url",
      display: "chip",
      method: "typing",
      url: WEB_URL,
    });
  });

  it("lands the chip when typing on and keeps every character after it, in order", () => {
    const { adapter, editor, inline, menu, paste, typeText } = setup();
    paste(WEB_URL);

    typeText("x");

    expect(menu()).toBeNull();
    expect(inline()).toEqual([chipFor(WEB_URL), typed("x")]);

    typeText("yz ,");

    expect(inline()).toEqual([chipFor(WEB_URL), typed("xyz ,")]);
    expect(editor.state.selection.from).toBe(7);
    expect(adapter.onReferenceInserted).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ display: "chip", method: "typing", url: WEB_URL }),
    );
  });

  it("lands the chip in the middle of a sentence when typing on", () => {
    const { editor, inline, paste, typeText } = setup("<p>See later</p>");
    editor.commands.setTextSelection(5);
    paste(WEB_URL);

    typeText(",");

    expect(inline()).toEqual([typed("See "), chipFor(WEB_URL), typed(",later")]);
  });

  it("lands a block when Block is highlighted and the person types on", () => {
    const { adapter, editor, paste, press, typeText } = setup();
    paste(WEB_URL);

    press("ArrowDown");
    typeText("x");

    const { content } = editor.getJSON();
    expect(content?.[0]).toEqual({ type: "paragraph", content: [typed("x")] });
    expect(content?.[1]).toMatchObject({
      type: "referenceBlock",
      attrs: { provider: "web", url: WEB_URL },
    });
    expect(editor.state.selection.from).toBe(2);
    expect(adapter.onReferenceInserted).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ display: "block", method: "typing", url: WEB_URL }),
    );
  });

  it("lands a preferred block on Space without leaving the space behind", () => {
    const { editor, paste, typeText } = setup();
    paste(YOUTUBE_URL);

    typeText(" ");

    const { content } = editor.getJSON();
    expect(content?.[0]).toMatchObject({
      type: "referenceBlock",
      attrs: { provider: "web", url: YOUTUBE_URL },
    });
    expect(content?.[1]).not.toHaveProperty("content");
  });

  it("keeps the link when Link is highlighted and the person types on", () => {
    const { adapter, inline, menu, paste, press, typeText } = setup();
    paste(WEB_URL);

    press("ArrowUp");
    typeText(" ");

    expect(menu()).toBeNull();
    expect(inline()).toEqual([linked(WEB_URL), typed(" ")]);
    expect(adapter.onReferenceInserted).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ display: "link", method: "typing", url: WEB_URL }),
    );
  });

  it.each(["Backspace", "Delete"])("keeps the link on %s and never lands a chip", (key) => {
    const { adapter, inline, menu, paste, press, typeText } = setup();
    paste(WEB_URL);

    press(key);
    typeText("x");

    expect(menu()).toBeNull();
    expect(inline()).toEqual([linked(WEB_URL), typed("x")]);
    expect(adapter.onReferenceInserted).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ display: "link", method: "typed_through", url: WEB_URL }),
    );
  });

  it("lets undo remove the paste without landing a chip", () => {
    const { adapter, editor, inline, menu, paste, press } = setup();
    paste(WEB_URL);

    press("z", { ctrlKey: true });
    editor.commands.undo();

    expect(menu()).toBeNull();
    expect(inline()).toBeUndefined();
    expect(adapter.onReferenceInserted).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ display: "link", method: "typed_through", url: WEB_URL }),
    );
  });

  it("keeps the link when the person edits inside it", () => {
    const { adapter, editor, inline, menu, paste, typeText } = setup();
    paste(WEB_URL);

    editor.commands.setTextSelection(5);
    flushSync();
    expect(menu()).not.toBeNull();
    typeText("x");

    expect(menu()).toBeNull();
    expect(inline()?.some((node) => node.type === "externalReference")).toBe(false);
    expect(adapter.onReferenceInserted).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ display: "link", method: "outside", url: WEB_URL }),
    );
  });

  it("leaves the menu open while only a modifier is held", () => {
    const { adapter, inline, menu, paste, press } = setup();
    paste(WEB_URL);

    press("Shift");
    press("AltGraph");

    expect(menu()).not.toBeNull();
    expect(inline()).toEqual([linked(WEB_URL)]);
    expect(adapter.onReferenceInserted).not.toHaveBeenCalled();
  });

  it("lands the chip before a key that moves the caret acts", () => {
    const { adapter, inline, menu, paste, press } = setup();
    paste(WEB_URL);

    press("ArrowLeft");

    expect(menu()).toBeNull();
    expect(inline()).toEqual([chipFor(WEB_URL), typed(" ")]);
    expect(adapter.onReferenceInserted).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ display: "chip", method: "away", url: WEB_URL }),
    );
  });

  it("lands the chip when the caret is placed elsewhere and leaves the caret there", () => {
    const { adapter, editor, menu, paste } = setup("<p>Intro</p><p></p>");
    editor.commands.setTextSelection(8);
    paste(WEB_URL);

    editor.commands.setTextSelection(3);
    flushSync();

    expect(menu()).toBeNull();
    expect(editor.getJSON().content?.[1]?.content).toEqual([chipFor(WEB_URL), typed(" ")]);
    expect(editor.state.selection.from).toBe(3);
    expect(adapter.onReferenceInserted).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ display: "chip", method: "away", url: WEB_URL }),
    );
  });

  it("lands the chip when the editor loses focus", () => {
    const { adapter, editor, inline, menu, paste } = setup();
    paste(WEB_URL);

    editor.view.dom.dispatchEvent(new FocusEvent("blur"));
    flushSync();

    expect(menu()).toBeNull();
    expect(inline()).toEqual([chipFor(WEB_URL), typed(" ")]);
    expect(adapter.onReferenceInserted).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ display: "chip", method: "away", url: WEB_URL }),
    );
  });

  it("lands the first chip before a second link is pasted from the menu bar", () => {
    const { adapter, inline, menu, paste, pasteIntoView } = setup();
    paste(WEB_URL);

    pasteIntoView(LINEAR_URL);

    expect(menu()).not.toBeNull();
    expect(inline()).toEqual([chipFor(WEB_URL), typed(" "), linked(LINEAR_URL)]);
    expect(adapter.onReferenceInserted).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ display: "chip", method: "away", url: WEB_URL }),
    );
  });

  it("waits for a composition to commit before landing the chip", async () => {
    const { adapter, editor, inline, menu, paste, press, compose } = setup();
    paste(WEB_URL);

    press("Process");
    compose("compositionstart");
    editor.view.dispatch(editor.state.tr.insertText("に"));
    flushSync();

    expect(menu()).not.toBeNull();
    expect(inline()).toEqual([linked(WEB_URL), typed("に")]);
    expect(adapter.onReferenceInserted).not.toHaveBeenCalled();

    compose("compositionend");
    await nextTask();
    flushSync();

    expect(menu()).toBeNull();
    expect(inline()).toEqual([chipFor(WEB_URL), typed("に")]);
    expect(adapter.onReferenceInserted).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ display: "chip", method: "typing", url: WEB_URL }),
    );
  });

  it("brings the link back with one undo after typing on, keeping what was typed", () => {
    const { editor, inline, paste, typeText } = setup();
    paste(WEB_URL);
    typeText("x");

    editor.commands.undo();

    expect(inline()).toEqual([linked(WEB_URL), typed("x")]);
  });

  it("restores the link with one undo and removes the paste with a second", () => {
    const { editor, inline, paste, press } = setup();
    paste(WEB_URL);
    press("Enter");

    editor.commands.undo();
    expect(inline()).toEqual([linked(WEB_URL)]);

    editor.commands.undo();
    expect(inline()).toBeUndefined();
  });

  it("never sends on Enter while the menu is open", () => {
    const { inline, onSend, paste, press } = setup();
    paste(WEB_URL);

    press("Enter");

    expect(onSend).not.toHaveBeenCalled();
    expect(inline()?.[0]).toMatchObject({ type: "externalReference" });
  });

  it.each(["messages", "circleChat"] as const)(
    "picks on Enter and sends on the next Enter in the %s surface",
    (surface) => {
      const { inline, isRegisteredOpen, menu, onSend, paste, press } = setup(
        "<p></p>",
        {},
        surface,
      );
      paste(WEB_URL);

      press("Enter");

      expect(onSend).not.toHaveBeenCalled();
      expect(menu()).toBeNull();
      expect(isRegisteredOpen()).toBe(false);
      expect(inline()?.[0]).toMatchObject({ type: "externalReference" });

      press("Enter");

      expect(onSend).toHaveBeenCalledOnce();
    },
  );

  it("lands a block on Enter in the circle chat surface without sending", () => {
    const { editor, onSend, paste, press } = setup("<p></p>", {}, "circleChat");
    paste(YOUTUBE_URL);

    press("Enter");

    expect(onSend).not.toHaveBeenCalled();
    expect(editor.getJSON().content?.[0]).toMatchObject({
      type: "referenceBlock",
      attrs: { provider: "web", url: YOUTUBE_URL },
    });
  });

  it("still turns a person URL into a mention", async () => {
    const { inline, menu, paste } = setup();

    expect(paste(PERSON_URL)).toBe(true);
    expect(menu()).toBeNull();
    await Promise.resolve();
    await Promise.resolve();

    expect(inline()?.[0]).toMatchObject({ type: "mention" });
  });

  it("offers the menu for a conversation URL and inserts a Reintersect chip", () => {
    const { inline, menu, paste, press } = setup();

    expect(paste(CONVERSATION_URL)).toBe(true);
    expect(menu()).not.toBeNull();
    press("Enter");

    expect(inline()?.[0]).toMatchObject({
      type: "externalReference",
      attrs: { provider: "reintersect", identifier: "post:post-1", url: CONVERSATION_URL },
    });
  });

  it.each(["link", "chip", "block"] as const)(
    "pastes a native chat message as a %s without losing its hash or becoming a mention",
    (display) => {
      const { adapter, editor, inline, menu, paste, press } = setup();

      expect(paste(MESSAGE_URL)).toBe(true);
      expect(menu()).not.toBeNull();
      expect(inline()).toEqual([linked(MESSAGE_URL)]);
      if (display === "link") press("ArrowUp");
      if (display === "block") press("ArrowDown");
      press("Enter");

      if (display === "link") {
        expect(inline()).toEqual([linked(MESSAGE_URL)]);
      } else {
        const node = display === "block" ? editor.getJSON().content?.[0] : inline()?.[0];

        expect(node).toMatchObject({
          type: display === "block" ? "referenceBlock" : "externalReference",
          attrs: { provider: "reintersect", identifier: "message:message-1", url: MESSAGE_URL },
        });
      }
      expect(adapter.onReferenceInserted).toHaveBeenCalledExactlyOnceWith({
        provider: "reintersect",
        source: "paste_url",
        display,
        method: "keyboard",
        url: MESSAGE_URL,
      });
    },
  );

  it.each(["link", "chip", "block"] as const)(
    "keeps full backend message contents out of persisted %s JSON and HTML",
    async (display) => {
      const { editor, inline, paste, press, settle } = setup();
      paste(MESSAGE_URL);
      if (display === "link") press("ArrowUp");
      if (display === "block") press("ArrowDown");
      press("Enter");
      await settle(MESSAGE_DETAILS);

      expect(JSON.stringify(editor.getJSON())).not.toContain("Source-only");
      expect(editor.getHTML()).not.toContain("Source-only");
      expect(editor.getHTML()).toContain("#chat-message-1");
      if (display === "link") {
        expect(inline()).toEqual([linked(MESSAGE_URL)]);
        return;
      }

      const attrs = {
        provider: "reintersect" as const,
        identifier: "message:message-1",
        url: MESSAGE_URL,
        title: "Message",
      };
      const pos = display === "block" ? 0 : 1;
      const node = editor.state.doc.nodeAt(pos);

      expect(node?.attrs).toEqual(attrs);
      expect(editor.getHTML()).toContain('data-title="Message"');
      editor.commands.setReferenceDisplay({ pos, display: "link" });
      expect(editor.getHTML()).toContain(`href="${MESSAGE_URL}"`);
      expect(editor.getHTML()).not.toContain("Source-only");

      const destination = display === "block" ? "chip" : "block";

      editor.commands.linkToReference({ from: 1, to: 1, attrs, display: destination });
      expect(JSON.stringify(editor.getJSON())).not.toContain("Source-only");
      expect(editor.getHTML()).toContain('data-title="Message"');
      expect(editor.getHTML()).toContain("#chat-message-1");
      expect(editor.getHTML()).not.toContain("Source-only");
    },
  );

  it("applies the chosen chip once a share link resolves", async () => {
    const { adapter, inline, menu, paste, press, settle } = setup();
    paste(SHARE_URL);

    press("Enter");

    expect(menu()).toBeNull();
    expect(inline()).toEqual([linked(SHARE_URL)]);
    expect(adapter.onReferenceInserted).not.toHaveBeenCalled();

    await settle(granolaNote);

    expect(inline()?.[0]).toMatchObject({
      type: "externalReference",
      attrs: { provider: "granola", identifier: NOTE_ID, title: "Weekly sync" },
    });
    expect(adapter.onReferenceInserted).toHaveBeenCalledExactlyOnceWith({
      provider: "granola",
      source: "paste_url",
      display: "chip",
      method: "keyboard",
      url: granolaNote.url,
    });
  });

  it("keeps a share link as a link when the lookup fails", async () => {
    const { inline, paste, press, settle } = setup();
    paste(SHARE_URL);
    press("Enter");

    await settle();

    expect(inline()).toEqual([linked(SHARE_URL)]);
  });

  it("lands a share link's chip behind what was typed once it resolves", async () => {
    const { adapter, inline, menu, paste, settle, typeText } = setup();
    paste(SHARE_URL);

    typeText("x");

    expect(menu()).toBeNull();
    expect(inline()).toEqual([linked(SHARE_URL), typed("x")]);
    expect(adapter.onReferenceInserted).not.toHaveBeenCalled();

    await settle(granolaNote);

    expect(inline()).toEqual([chipFor(granolaNote.url), typed("x")]);
    expect(adapter.onReferenceInserted).toHaveBeenCalledExactlyOnceWith({
      provider: "granola",
      source: "paste_url",
      display: "chip",
      method: "typing",
      url: granolaNote.url,
    });
  });

  it("keeps a share link as a link when the person typed on and the lookup fails", async () => {
    const { adapter, inline, paste, settle, typeText } = setup();
    paste(SHARE_URL);
    typeText("x");

    await settle();

    expect(inline()).toEqual([linked(SHARE_URL), typed("x")]);
    expect(adapter.onReferenceInserted).not.toHaveBeenCalled();
  });

  it("prefers a block for a call link pasted alone on its own line, keeping its moment", () => {
    const { editor, menu, paste, press } = setup();

    paste(`${RECAP_URL}?segment=12`);
    expect(menu()?.querySelector("[data-highlighted]")?.getAttribute("data-display")).toBe("block");
    press("Enter");

    expect(editor.getJSON().content?.[0]).toMatchObject({
      type: "referenceBlock",
      attrs: { identifier: "call:call-1", url: `${RECAP_URL}?segment=12` },
    });
  });

  it("prefers a block for an embeddable link pasted alone on its own line", () => {
    const { editor, menu, paste, press } = setup();

    paste(YOUTUBE_URL);
    expect(menu()?.querySelector("[data-highlighted]")?.getAttribute("data-display")).toBe("block");
    press("Enter");

    expect(editor.getJSON().content?.[0]).toMatchObject({
      type: "referenceBlock",
      attrs: { provider: "web", url: YOUTUBE_URL },
    });
  });

  it("keeps the chip first for an embeddable link pasted into a sentence", () => {
    const { editor, menu, paste } = setup("<p>Watch </p>");
    editor.commands.setTextSelection(7);

    paste(YOUTUBE_URL);

    expect(menu()?.querySelector("[data-highlighted]")?.getAttribute("data-display")).toBe("chip");
  });

  it("keeps the chip first for a plain web link pasted alone", () => {
    const { menu, paste } = setup();

    paste(WEB_URL);

    expect(menu()?.querySelector("[data-highlighted]")?.getAttribute("data-display")).toBe("chip");
  });

  it("keeps the chip first for a call link pasted into a sentence", () => {
    const { editor, menu, paste } = setup("<p>See </p>");
    editor.commands.setTextSelection(5);

    paste(RECAP_URL);

    expect(menu()?.querySelector("[data-highlighted]")?.getAttribute("data-display")).toBe("chip");
  });

  it("lands the call a recap share link names once it resolves", async () => {
    const shared = Promise.withResolvers<ResolvedCallShare>();
    const resolveCallShare = vi.fn(() => shared.promise);
    const { editor, menu, paste, press } = setup("<p></p>", {
      resolveCallShare,
      shareOrigins: [],
    });

    paste(RECAP_SHARE_URL);
    expect(menu()).not.toBeNull();
    press("Enter");
    shared.resolve(sharedCall);
    await new Promise((resolve) => setTimeout(resolve, 0));
    flushSync();

    expect(resolveCallShare).toHaveBeenCalledExactlyOnceWith(RECAP_SHARE_URL);
    expect(editor.getJSON().content?.[0]).toMatchObject({
      type: "referenceBlock",
      attrs: { identifier: "call:call-1", url: `${RECAP_URL}?segment=12`, title: "Pricing review" },
    });
  });

  it("closes the menu and keeps a recap share link that does not resolve", async () => {
    const shared = Promise.withResolvers<ResolvedCallShare>();
    const { adapter, inline, menu, paste } = setup("<p></p>", {
      resolveCallShare: () => shared.promise,
      shareOrigins: [],
    });

    paste(RECAP_SHARE_URL);
    shared.reject(new Error("not found"));
    await new Promise((resolve) => setTimeout(resolve, 0));
    flushSync();

    expect(menu()).toBeNull();
    expect(inline()).toEqual([linked(RECAP_SHARE_URL)]);
    expect(adapter.onReferenceInserted).not.toHaveBeenCalled();
  });

  it("lands the chip on a pointer down outside the editor", () => {
    const { adapter, inline, menu, paste } = setup();
    paste(WEB_URL);

    document.body.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }));
    flushSync();

    expect(menu()).toBeNull();
    expect(inline()).toEqual([chipFor(WEB_URL), typed(" ")]);
    expect(adapter.onReferenceInserted).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ display: "chip", method: "away", url: WEB_URL }),
    );
  });
});

const PASTE_ADAPTER_KEY = Symbol.for("@reintersect/tiptap/integration-reference-paste-adapter");
const INSERT_TARGET_KEY = Symbol.for("@reintersect/tiptap/integration-insert-target");
const DEPLOY_URL = "https://deploys.example.com/acme/dpl_1";
const DEPLOY_PLACEMENT = { identifier: "app_deploys:deployment:dpl_1", url: DEPLOY_URL };
const CIRCLE: IntegrationInsertTarget = { kind: "circle", circleId: "circle-1" };

const appClaims = (claimable = true) => {
  const answer = Promise.withResolvers<IntegrationReferencePlacement | undefined>();
  const claim = vi.fn<IntegrationReferencePasteAdapter["claim"]>(() => answer.promise);
  const contexts: ReadonlyArray<readonly [unknown, unknown]> = [
    [PASTE_ADAPTER_KEY, { claimable, claim } satisfies IntegrationReferencePasteAdapter],
    [INSERT_TARGET_KEY, () => CIRCLE],
  ];

  const answerWith = async (placement: IntegrationReferencePlacement | undefined) => {
    answer.resolve(placement);
    await answer.promise;
    await Promise.resolve();
    await Promise.resolve();
    flushSync();
  };

  return { claim, contexts, answerWith };
};

describe("reference paste menu with installed apps", () => {
  it("offers the app reference once an installed app claims the link", async () => {
    const { answerWith, claim, contexts } = appClaims();
    const { adapter, inline, menu, paste, press } = setup("<p></p>", {}, "comments", contexts);

    expect(paste(DEPLOY_URL)).toBe(true);
    expect(menu()).not.toBeNull();
    expect(claim).toHaveBeenCalledExactlyOnceWith({ url: DEPLOY_URL, target: CIRCLE });

    await answerWith(DEPLOY_PLACEMENT);
    press("Enter");

    expect(inline()?.[0]).toMatchObject({
      type: "externalReference",
      attrs: {
        provider: "integration",
        identifier: DEPLOY_PLACEMENT.identifier,
        url: DEPLOY_URL,
        title: "deploys.example.com/acme/dpl_1",
      },
    });
    expect(adapter.resolve).not.toHaveBeenCalled();
    expect(adapter.onReferenceInserted).toHaveBeenCalledExactlyOnceWith({
      provider: "integration",
      source: "paste_url",
      display: "chip",
      method: "keyboard",
      url: DEPLOY_URL,
    });
  });

  it("lands an early choice as the app reference once the app answers", async () => {
    const { answerWith, contexts } = appClaims();
    const { editor, inline, menu, paste, press } = setup("<p></p>", {}, "comments", contexts);
    paste(DEPLOY_URL);

    press("ArrowDown");
    press("Enter");

    expect(menu()).toBeNull();
    expect(inline()).toEqual([linked(DEPLOY_URL)]);

    await answerWith(DEPLOY_PLACEMENT);

    expect(editor.getJSON().content?.[0]).toMatchObject({
      type: "referenceBlock",
      attrs: { provider: "integration", identifier: DEPLOY_PLACEMENT.identifier },
    });
  });

  it("falls back to the web reference when no app claims the link", async () => {
    const { answerWith, contexts } = appClaims();
    const { adapter, inline, paste, press } = setup("<p></p>", {}, "comments", contexts);
    paste(DEPLOY_URL);

    await answerWith(undefined);
    press("Enter");

    expect(inline()?.[0]).toMatchObject({
      type: "externalReference",
      attrs: { provider: "web", url: DEPLOY_URL, title: null },
    });
    expect(adapter.resolve).toHaveBeenCalledWith(expect.objectContaining({ provider: "web" }));
  });

  it("lands a withheld link chosen early as a plain link chip and looks up its title", async () => {
    const { answerWith, contexts } = appClaims();
    const { adapter, inline, paste, press } = setup("<p></p>", {}, "comments", contexts);
    paste(DEPLOY_URL);
    press("Enter");

    await answerWith(undefined);

    expect(inline()?.[0]).toMatchObject({
      type: "externalReference",
      attrs: { provider: "web", url: DEPLOY_URL, title: null },
    });
    expect(adapter.resolve).toHaveBeenCalledWith(expect.objectContaining({ provider: "web" }));
    expect(adapter.onReferenceInserted).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ provider: "web", display: "chip", method: "keyboard" }),
    );
  });

  it("keeps the built-in menu when no installed app declares a reference", () => {
    const { claim, contexts } = appClaims(false);
    const { inline, paste, press } = setup("<p></p>", {}, "comments", contexts);
    paste(WEB_URL);

    press("Enter");

    expect(claim).not.toHaveBeenCalled();
    expect(inline()?.[0]).toMatchObject({
      type: "externalReference",
      attrs: { provider: "web", url: WEB_URL },
    });
  });

  it("never asks apps about a link a built-in provider owns", () => {
    const { claim, contexts } = appClaims();
    const { inline, paste, press } = setup("<p></p>", {}, "comments", contexts);
    paste(LINEAR_URL);

    press("Enter");

    expect(claim).not.toHaveBeenCalled();
    expect(inline()?.[0]).toMatchObject({ attrs: { provider: "linear" } });
  });
});

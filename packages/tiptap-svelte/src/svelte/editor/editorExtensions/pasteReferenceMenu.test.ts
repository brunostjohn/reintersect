/// <reference lib="es2024.promise" />
// @vitest-environment jsdom

import type { ExternalReferenceDetails } from "@reintersect/effect/schema";
import type {
  ExternalReferenceAdapter,
  ResolvedCallShare,
} from "#svelte/nodes/externalReference/index.ts";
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
} as ExternalReferenceDetails;

const personMention = makeMentionNode({
  id: MentionIdSchema.make("person-1"),
  itemType: "person",
  text: "Ada Lovelace",
});

const editors: Editor[] = [];

const setup = (content = "<p></p>", host: Partial<ExternalReferenceAdapter> = {}) => {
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
      sendBehavior.configure({ contexts, surface: "comments", onSend }),
    ],
  });
  editors.push(editor);

  const paste = (text: string) => {
    const event = new Event("paste", { bubbles: true, cancelable: true });
    Object.defineProperty(event, "clipboardData", {
      value: { getData: (type: string) => (type === "text/plain" ? text : "") },
    });
    const handled = editor.view.someProp("handlePaste", (handler) =>
      handler(editor.view, event as ClipboardEvent, Slice.empty),
    );
    flushSync();
    return handled ?? false;
  };

  const press = (key: string) => {
    editor.view.dom.dispatchEvent(
      new KeyboardEvent("keydown", { bubbles: true, cancelable: true, key }),
    );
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
    press,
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

  it("keeps the link on Escape", () => {
    const { adapter, inline, isRegisteredOpen, menu, paste, press } = setup();
    paste(WEB_URL);

    press("Escape");

    expect(menu()).toBeNull();
    expect(isRegisteredOpen()).toBe(false);
    expect(inline()).toEqual([linked(WEB_URL)]);
    expect(adapter.onReferenceInserted).toHaveBeenCalledExactlyOnceWith({
      provider: "web",
      source: "paste_url",
      display: "link",
      method: "escape",
      url: WEB_URL,
    });
  });

  it("lets another key type through without extending the link", () => {
    const { adapter, editor, inline, menu, paste, press } = setup();
    paste(WEB_URL);

    press("x");
    editor.view.dispatch(editor.state.tr.insertText("x"));

    expect(menu()).toBeNull();
    expect(inline()).toEqual([linked(WEB_URL), { type: "text", text: "x" }]);
    expect(adapter.onReferenceInserted).toHaveBeenCalledWith(
      expect.objectContaining({ display: "link", method: "typed_through", url: WEB_URL }),
    );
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

  it("dismisses on a pointer down outside the editor", () => {
    const { adapter, inline, menu, paste } = setup();
    paste(WEB_URL);

    document.body.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }));
    flushSync();

    expect(menu()).toBeNull();
    expect(inline()).toEqual([linked(WEB_URL)]);
    expect(adapter.onReferenceInserted).toHaveBeenCalledWith(
      expect.objectContaining({ display: "link", method: "outside", url: WEB_URL }),
    );
  });
});

/// <reference lib="es2024.promise" />
// @vitest-environment jsdom

import type { ExternalReferenceAttrs } from "@reintersect/tiptap/isomorphic";
import type { ExternalReferenceAdapter } from "#svelte/nodes/externalReference/index.ts";
import type { AppReferenceClaims } from "./appReferenceClaims";
import { ExternalReference, PasteCleanup } from "@reintersect/tiptap/isomorphic";
import { Editor } from "@tiptap/core";
import { Link } from "@tiptap/extension-link";
import { Slice } from "@tiptap/pm/model";
import { StarterKit } from "@tiptap/starter-kit";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PasteExternalReferenceLinks } from "./pasteExternalReferenceLinks";
import { PasteMarkdown } from "./pasteMarkdown";

const uiStubs = vi.hoisted(() => {
  const create = () => ({
    COMPACT_MENU_CONTENT_CLASS: "compact-menu",
    buttonVariants: () => "button",
    cn: (...classes: Array<string | false | undefined>) => classes.filter(Boolean).join(" "),
    syncShimmerPhase: () => undefined,
    useIsPhone: () => ({ current: false }),
    useTimestamp: () => ({ time: "2h ago" }),
  });
  const cache: { stubs?: Promise<Awaited<ReturnType<typeof create>>> } = {};

  return () => (cache.stubs ??= Promise.resolve(create()));
});

vi.mock("@reintersect/ui/utils", async (importOriginal) => {
  const { cn } = await uiStubs();

  return { ...(await importOriginal<Record<string, unknown>>()), cn };
});
vi.mock("@reintersect/ui/attachments", async (importOriginal) => {
  const { syncShimmerPhase } = await uiStubs();

  return { ...(await importOriginal<Record<string, unknown>>()), syncShimmerPhase };
});
vi.mock("@reintersect/ui/isMobile", async (importOriginal) => {
  const { useIsPhone } = await uiStubs();

  return { ...(await importOriginal<Record<string, unknown>>()), useIsPhone };
});
vi.mock("@reintersect/ui/useTimestamp", async (importOriginal) => {
  const { useTimestamp } = await uiStubs();

  return { ...(await importOriginal<Record<string, unknown>>()), useTimestamp };
});

const editors: Editor[] = [];
const url = "https://linear.app/acme/issue/REI-123";
const details = {
  provider: "linear" as const,
  identifier: "REI-123",
  url,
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

const setup = (
  adapter?: ExternalReferenceAdapter,
  withLink = true,
  urls = true,
  appReferences?: AppReferenceClaims,
) => {
  const editor = new Editor({
    element: document.createElement("div"),
    extensions: [
      StarterKit.configure({ link: false }),
      ...(withLink ? [Link] : []),
      PasteMarkdown,
      ExternalReference().baseNodeCreate(),
      PasteExternalReferenceLinks.configure({ adapter, appReferences, urls }),
      PasteCleanup,
    ],
    content: "<p></p>",
  });
  editors.push(editor);
  const paste = (text: string) => {
    const event = new Event("paste", { cancelable: true });
    Object.defineProperty(event, "clipboardData", {
      value: { getData: (type: string) => (type === "text/plain" ? text : "") },
    });
    return editor.view.someProp("handlePaste", (handler) =>
      handler(editor.view, event as ClipboardEvent, Slice.empty),
    );
  };
  const pasteHtml = (html: string, text: string) => {
    const event = new Event("paste", { cancelable: true });
    const getClipboardData = (type: string) => {
      if (type === "text/plain") return text;
      if (type === "text/html") return html;
      return "";
    };
    Object.defineProperty(event, "clipboardData", {
      value: { getData: getClipboardData },
    });
    return { event, handled: editor.view.pasteHTML(html, event as ClipboardEvent) };
  };
  return { editor, paste, pasteHtml, content: () => editor.getJSON().content?.[0]?.content };
};

const resolver = () => {
  const pending = Promise.withResolvers<typeof details>();
  const adapter: ExternalReferenceAdapter = {
    onReferenceInserted: vi.fn(),
    resolve: vi.fn(() => pending.promise),
    scopeKey: vi.fn(() => "workspace-1"),
    settingsHref: () => "/settings/workspace/integrations",
    accountSettingsHref: () => "/settings/agents/connectors",
  };
  return { adapter, pending };
};

afterEach(() => {
  editors.splice(0).forEach((editor) => {
    editor.destroy();
  });
});

describe("external reference paste", () => {
  it("reports a URL insertion once without sending issue content to the callback", async () => {
    const { adapter, pending } = resolver();
    const { paste } = setup(adapter);
    paste(url);
    pending.resolve(details);
    await pending.promise;
    expect(adapter.onReferenceInserted).toHaveBeenCalledExactlyOnceWith({
      provider: "linear",
      source: "paste_url",
      display: "chip",
      url,
    });
  });

  it("reports an identifier only once it becomes an inserted reference", async () => {
    const { adapter, pending } = resolver();
    const { paste } = setup(adapter);
    paste("REI-123");
    expect(adapter.onReferenceInserted).not.toHaveBeenCalled();
    pending.resolve(details);
    await pending.promise;
    expect(adapter.onReferenceInserted).toHaveBeenCalledExactlyOnceWith({
      provider: "linear",
      source: "paste_identifier",
      display: "chip",
      url,
    });
  });
  it.each(["codeBlock", "code"])("preserves pasted text inside %s", (format) => {
    const { adapter } = resolver();
    const { editor, paste, content } = setup(adapter);
    if (format === "codeBlock") editor.commands.setCodeBlock();
    if (format === "code") editor.commands.setCode();

    expect(paste(url)).not.toBe(true);
    expect(paste("REI-123")).not.toBe(true);
    expect(adapter.resolve).not.toHaveBeenCalled();
    expect(content()).toBeUndefined();
  });

  it("round-trips canonical HTML without losing identity or title", () => {
    const { editor } = setup();
    editor.commands.setContent({
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            {
              type: "externalReference",
              attrs: {
                provider: details.provider,
                identifier: details.identifier,
                url,
                title: details.title,
              },
            },
          ],
        },
      ],
    });
    const original = editor.getJSON();
    const html = editor.getHTML();
    editor.commands.setContent(html);
    expect(editor.getJSON()).toEqual(original);
  });

  it("preserves canonical references from rich HTML without resolving their text", () => {
    const { adapter } = resolver();
    const { editor, pasteHtml, content } = setup(adapter);
    const html = `<p><span data-type="externalReference" data-provider="linear" data-identifier="${details.identifier}" data-url="${url}" data-title="${details.title}">REI-123 · Fix retries (${url})</span></p>`;

    const { handled } = pasteHtml(html, details.identifier);

    expect(handled).toBe(true);
    expect(adapter.resolve).not.toHaveBeenCalled();
    expect(content()?.[0]).toMatchObject({
      type: "externalReference",
      attrs: {
        identifier: details.identifier,
        url,
        title: details.title,
      },
    });
    editor.commands.undo();
    expect(content()).toBeUndefined();
  });

  it("preserves a pasted HTML link target without resolving its text", () => {
    const { adapter } = resolver();
    const { pasteHtml, content } = setup(adapter);
    const sourceUrl = "https://linear.app/source/issue/REI-123";
    const { handled } = pasteHtml(`<p><a href="${sourceUrl}">REI-123</a></p>`, "REI-123");

    expect(handled).toBe(true);
    expect(adapter.resolve).not.toHaveBeenCalled();
    expect(content()?.[0]).toMatchObject({
      type: "text",
      text: details.identifier,
      marks: [{ type: "link", attrs: { href: sourceUrl } }],
    });
  });

  it("preserves a Linear anchor when the target schema drops links", () => {
    const { adapter } = resolver();
    const { pasteHtml, content } = setup(adapter, false);
    const sourceUrl = "https://linear.app/source/issue/REI-123";
    const { handled } = pasteHtml(`<p><a href="${sourceUrl}">REI-123</a></p>`, "REI-123");

    expect(handled).toBe(true);
    expect(adapter.resolve).not.toHaveBeenCalled();
    expect(content()?.[0]).toMatchObject({
      type: "externalReference",
      attrs: { identifier: details.identifier, url: sourceUrl, title: null },
    });
  });

  it("does not infer an ID from an unsupported anchor when links are dropped", () => {
    const { adapter } = resolver();
    const { pasteHtml, content } = setup(adapter, false);
    const { handled } = pasteHtml(
      '<p><a href="https://example.com/REI-123">REI-123</a></p>',
      "REI-123",
    );

    expect(handled).toBe(true);
    expect(adapter.resolve).not.toHaveBeenCalled();
    expect(content()?.[0]).toMatchObject({ type: "text", text: details.identifier });
    expect(content()?.[0]?.type).not.toBe("externalReference");
  });

  it("upgrades a plain URL during a DOM paste", () => {
    const { pasteHtml, content } = setup();

    expect(pasteHtml(`<p>${url}</p>`, url).handled).toBe(true);
    expect(content()?.[0]).toMatchObject({
      type: "externalReference",
      attrs: { identifier: details.identifier, url, title: null },
    });
  });

  it("upgrades a plain-text URL parsed by the Markdown clipboard extension", () => {
    const { editor, content } = setup();
    const event = new Event("paste", { bubbles: true, cancelable: true });
    Object.defineProperty(event, "clipboardData", {
      value: { getData: (type: string) => (type === "text/plain" ? url : ""), files: [] },
    });

    editor.view.dom.dispatchEvent(event);

    expect(content()?.[0]).toMatchObject({
      type: "externalReference",
      attrs: { identifier: details.identifier, url, title: null },
    });
    expect(editor.commands.undo()).toBe(true);
    expect(content()).toBeUndefined();
  });

  it("preserves a Markdown link label and target alongside external-reference paste", () => {
    const { editor, content } = setup();
    const event = new Event("paste", { bubbles: true, cancelable: true });
    Object.defineProperty(event, "clipboardData", {
      value: {
        getData: (type: string) => (type === "text/plain" ? `[Issue](${url})` : ""),
        files: [],
      },
    });

    editor.view.dom.dispatchEvent(event);

    expect(content()?.[0]).toMatchObject({
      type: "text",
      text: "Issue",
      marks: [{ type: "link", attrs: { href: url } }],
    });
  });

  it("uses canonical details for a URL alias after resolution", async () => {
    const { adapter, pending } = resolver();
    const { paste, content } = setup(adapter);
    const oldUrl = "https://linear.app/acme/issue/REI-123/old-title#comment-1";
    const canonical = {
      ...details,
      identifier: "REI-456",
      url: "https://linear.app/acme/issue/REI-456/new-title#comment-1",
    };

    paste(oldUrl);
    pending.resolve(canonical);
    await pending.promise;

    expect(content()?.[0]).toMatchObject({
      type: "externalReference",
      attrs: {
        identifier: canonical.identifier,
        url: canonical.url,
      },
    });
  });
  it("inserts a URL chip immediately without a connection", () => {
    const { paste, content } = setup();
    expect(paste(url)).toBe(true);
    expect(content()?.[0]).toMatchObject({
      type: "externalReference",
      attrs: { identifier: "REI-123", url, title: null },
    });
  });

  it("resolves a bare ID and keeps enrichment in the paste undo step", async () => {
    const { adapter, pending } = resolver();
    const { editor, paste, content } = setup(adapter);
    paste("REI-123");
    expect(content()?.[0]).toMatchObject({ type: "text", text: "REI-123" });
    pending.resolve(details);
    await pending.promise;
    expect(content()?.[0]).toMatchObject({
      type: "externalReference",
      attrs: { title: details.title, url },
    });
    editor.commands.undo();
    expect(content()).toBeUndefined();
  });

  it.each(["edit", "undo", "scope"])("ignores a late ID result after %s", async (change) => {
    const { adapter, pending } = resolver();
    const { editor, paste, content } = setup(adapter);
    paste("REI-123");
    if (change === "edit") editor.commands.insertContentAt({ from: 2, to: 3 }, "x");
    if (change === "undo") editor.commands.undo();
    if (change === "scope") vi.mocked(adapter.scopeKey).mockReturnValue("workspace-2");
    pending.resolve(details);
    await pending.promise;
    expect(content()?.some((node) => node.type === "externalReference") ?? false).toBe(false);
    expect(adapter.onReferenceInserted).not.toHaveBeenCalled();
  });

  it("retains text after failed ID lookup", async () => {
    const { adapter, pending } = resolver();
    const { paste, content } = setup(adapter);
    paste("REI-123");
    pending.reject(new Error("Unavailable"));
    await pending.promise.catch(() => undefined);
    expect(content()?.[0]).toMatchObject({ type: "text", text: "REI-123" });
    expect(adapter.onReferenceInserted).not.toHaveBeenCalled();
  });

  it.each([
    "REI-123\n",
    " REI-123",
    "REI-123 ",
    "See REI-123 please",
    "https://linear.app/acme/settings",
    "REI-",
    "https://example.com",
  ])("leaves %s alone", (text) => {
    const { adapter } = resolver();
    const { paste, content } = setup(adapter);
    expect(paste(text)).not.toBe(true);
    expect(content()).toBeUndefined();
    expect(adapter.resolve).not.toHaveBeenCalled();
  });
});

describe("Granola reference paste", () => {
  const noteId = "3f0a8b6e-2c91-4d55-9a17-6b2e5d3c8f40";
  const shareUrl = `https://notes.granola.ai/t/${noteId}`;
  const noteUrl = `https://notes.granola.ai/d/${noteId}`;
  const note = {
    provider: "granola" as const,
    identifier: noteId,
    url: noteUrl,
    title: "Weekly sync",
    description: null,
  };

  const granolaResolver = () => {
    const pending = Promise.withResolvers<typeof note>();
    const adapter: ExternalReferenceAdapter = {
      onReferenceInserted: vi.fn(),
      resolve: vi.fn(() => pending.promise),
      scopeKey: vi.fn(() => "workspace-1"),
      settingsHref: () => "/settings/workspace/integrations",
      accountSettingsHref: () => undefined,
    };

    return { adapter, pending };
  };

  it.each([`https://notes.granola.ai/d/${noteId}`, `https://notes.granola.ai/t/${noteId}-standup`])(
    "inserts %s as a note chip immediately",
    (pasted) => {
      const { paste, content } = setup();

      expect(paste(pasted)).toBe(true);
      expect(content()?.[0]).toMatchObject({
        type: "externalReference",
        attrs: { provider: "granola", identifier: noteId, url: noteUrl, title: null },
      });
    },
  );

  it("keeps a bare share token as a link until the lookup answers", async () => {
    const { adapter, pending } = granolaResolver();
    const { paste, content } = setup(adapter);

    expect(paste(shareUrl)).toBe(true);
    expect(content()?.[0]).toMatchObject({
      type: "text",
      text: shareUrl,
      marks: [{ type: "link", attrs: { href: shareUrl } }],
    });
    expect(adapter.resolve).toHaveBeenCalledExactlyOnceWith({
      provider: "granola",
      kind: "share",
      identifier: noteId,
      url: shareUrl,
    });
    expect(adapter.onReferenceInserted).not.toHaveBeenCalled();

    pending.resolve(note);
    await pending.promise;

    expect(content()?.[0]).toMatchObject({
      type: "externalReference",
      attrs: { provider: "granola", identifier: noteId, url: noteUrl, title: note.title },
    });
    expect(adapter.onReferenceInserted).toHaveBeenCalledExactlyOnceWith({
      provider: "granola",
      source: "paste_url",
      display: "chip",
      url: noteUrl,
    });
  });

  it("leaves the share link alone when the lookup fails", async () => {
    const { adapter, pending } = granolaResolver();
    const { paste, content } = setup(adapter);
    paste(shareUrl);
    pending.reject(new Error("Unavailable"));
    await pending.promise.catch(() => undefined);

    expect(content()?.[0]).toMatchObject({
      type: "text",
      text: shareUrl,
      marks: [{ type: "link", attrs: { href: shareUrl } }],
    });
    expect(adapter.onReferenceInserted).not.toHaveBeenCalled();
  });

  it.each(["edit", "undo", "scope"])("ignores a late share result after %s", async (change) => {
    const { adapter, pending } = granolaResolver();
    const { editor, paste, content } = setup(adapter);
    paste(shareUrl);
    if (change === "edit") editor.commands.insertContentAt({ from: 2, to: 3 }, "x");
    if (change === "undo") editor.commands.undo();
    if (change === "scope") vi.mocked(adapter.scopeKey).mockReturnValue("workspace-2");
    pending.resolve(note);
    await pending.promise;

    expect(content()?.some((node) => node.type === "externalReference") ?? false).toBe(false);
    expect(adapter.onReferenceInserted).not.toHaveBeenCalled();
  });

  it("keeps the share link without a connection", () => {
    const { paste, content } = setup();

    expect(paste(shareUrl)).not.toBe(true);
    expect(content()).toBeUndefined();
  });
});

describe("identifier-only reference paste", () => {
  it.each([url, "https://notes.granola.ai/d/3f0a8b6e-2c91-4d55-9a17-6b2e5d3c8f40"])(
    "leaves the URL %s to the paste menu",
    (pasted) => {
      const { adapter } = resolver();
      const { paste, content } = setup(adapter, true, false);

      expect(paste(pasted)).not.toBe(true);
      expect(content()).toBeUndefined();
      expect(adapter.resolve).not.toHaveBeenCalled();
    },
  );

  it("still turns an identifier into a chip", async () => {
    const { adapter, pending } = resolver();
    const { paste, content } = setup(adapter, true, false);

    expect(paste("REI-123")).toBe(true);
    pending.resolve(details);
    await pending.promise;

    expect(content()?.[0]).toMatchObject({
      type: "externalReference",
      attrs: { identifier: "REI-123", url, title: details.title },
    });
    expect(adapter.onReferenceInserted).toHaveBeenCalledExactlyOnceWith({
      provider: "linear",
      source: "paste_identifier",
      display: "chip",
      url,
    });
  });
});

describe("call links in a composer with chips only", () => {
  const recap = "https://app.reintersect.com/circles/eng/conversation/post_1/call/call_1/summary";
  const share = "https://shared.reintersect.com/call/N01MfVlgN4haVNtZwBffueq9_ERHNfz5iSJj7NRlVU6";
  const fullCall = {
    provider: "reintersect" as const,
    kind: "call" as const,
    access: "full" as const,
    identifier: "call_1",
    url: recap,
    title: "Pricing review",
    description: null,
    postId: "post_1",
    circleId: "circle_1",
  };

  const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

  const callAdapter = () => {
    const pending = Promise.withResolvers<typeof fullCall>();
    const shared = Promise.withResolvers<{ details: typeof fullCall; timelineOriginMs: number }>();
    const adapter: ExternalReferenceAdapter = {
      onReferenceInserted: vi.fn(),
      resolve: vi.fn(() => pending.promise),
      resolveCallShare: vi.fn(() => shared.promise),
      scopeKey: vi.fn(() => "workspace-1"),
      settingsHref: () => undefined,
      accountSettingsHref: () => undefined,
    };

    return { adapter, pending, shared };
  };

  it("turns a recap link into a chip that keeps its moment once the call reads", async () => {
    const { adapter, pending } = callAdapter();
    const { paste, content } = setup(adapter);

    expect(paste(`${recap}?segment=12`)).toBe(true);
    expect(content()?.[0]).toMatchObject({
      type: "text",
      marks: [{ type: "link", attrs: { href: `${recap}?segment=12` } }],
    });

    pending.resolve(fullCall);
    await settle();

    expect(content()?.[0]).toMatchObject({
      type: "externalReference",
      attrs: { identifier: "call:call_1", url: `${recap}?segment=12`, title: "Pricing review" },
    });
    expect(adapter.onReferenceInserted).toHaveBeenCalledExactlyOnceWith({
      provider: "reintersect",
      source: "paste_url",
      display: "chip",
      url: `${recap}?segment=12`,
    });
  });

  it("turns a share link into the chip of the call it names in this workspace", async () => {
    const { adapter, shared } = callAdapter();
    const { paste, content } = setup(adapter);

    paste(`${share}?message=msg_1`);
    shared.resolve({
      details: { ...fullCall, url: `${recap}?pane=chat&message=msg_1` },
      timelineOriginMs: 1_790_000_000_000,
    });
    await settle();

    expect(adapter.resolveCallShare).toHaveBeenCalledExactlyOnceWith(`${share}?message=msg_1`);
    expect(content()?.[0]).toMatchObject({
      type: "externalReference",
      attrs: { identifier: "call:call_1", url: `${recap}?pane=chat&message=msg_1` },
    });
  });

  it("leaves a share link as a link when the call is not one the member can open", async () => {
    const { adapter, shared } = callAdapter();
    const { paste, content } = setup(adapter);

    paste(share);
    shared.reject(new Error("not found"));
    await settle();

    expect(content()?.[0]).toMatchObject({
      type: "text",
      marks: [{ type: "link", attrs: { href: share } }],
    });
    expect(adapter.onReferenceInserted).not.toHaveBeenCalled();
  });

  it("leaves a recap link as a link for a call the member cannot open", async () => {
    const { adapter, pending } = callAdapter();
    const { paste, content } = setup(adapter);

    paste(recap);
    pending.resolve({ ...fullCall, access: "restricted" } as unknown as typeof fullCall);
    await settle();

    expect(content()?.[0]).toMatchObject({ type: "text", marks: [{ type: "link" }] });
  });
});

describe("links an installed app claims", () => {
  const deployUrl = "https://deploys.example.com/acme/dpl_1";
  const deployAttrs: ExternalReferenceAttrs = {
    provider: "integration",
    identifier: "app_deploys:deployment:dpl_1",
    url: deployUrl,
    title: "deploys.example.com/acme/dpl_1",
  };

  const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

  const appClaims = (claimable = true) => {
    const answer = Promise.withResolvers<ExternalReferenceAttrs | undefined>();
    const claims: AppReferenceClaims = {
      claims: () => claimable,
      claim: vi.fn(() => answer.promise),
    };

    return { answer, claims };
  };

  it("turns the pasted link into the app's chip once the app claims it", async () => {
    const { adapter } = resolver();
    const { answer, claims } = appClaims();
    const { paste, content } = setup(adapter, true, true, claims);

    expect(paste(deployUrl)).toBe(true);
    expect(content()?.[0]).toMatchObject({
      type: "text",
      text: deployUrl,
      marks: [{ type: "link" }],
    });

    answer.resolve(deployAttrs);
    await settle();

    expect(content()?.[0]).toMatchObject({ type: "externalReference", attrs: deployAttrs });
    expect(claims.claim).toHaveBeenCalledExactlyOnceWith(deployUrl);
    expect(adapter.onReferenceInserted).toHaveBeenCalledExactlyOnceWith({
      provider: "integration",
      source: "paste_url",
      display: "chip",
      url: deployUrl,
    });
  });

  it("keeps a plain link when no app claims it or the app withholds it", async () => {
    const { adapter } = resolver();
    const { answer, claims } = appClaims();
    const { paste, content } = setup(adapter, true, true, claims);

    paste(deployUrl);
    answer.resolve(undefined);
    await settle();

    expect(content()).toEqual([
      { type: "text", text: deployUrl, marks: [expect.objectContaining({ type: "link" })] },
    ]);
    expect(adapter.onReferenceInserted).not.toHaveBeenCalled();
  });

  it("leaves the default paste alone when no installed app declares a reference", () => {
    const { adapter } = resolver();
    const { claims } = appClaims(false);
    const { paste } = setup(adapter, true, true, claims);

    expect(paste(deployUrl)).toBeFalsy();
    expect(claims.claim).not.toHaveBeenCalled();
  });

  it("never asks apps about a link a built-in provider owns", () => {
    const { adapter } = resolver();
    const { claims } = appClaims();
    const { paste, content } = setup(adapter, true, true, claims);

    paste(url);

    expect(claims.claim).not.toHaveBeenCalled();
    expect(content()?.[0]).toMatchObject({
      type: "externalReference",
      attrs: { provider: "linear" },
    });
  });

  it("asks apps nothing in an identifier-only composer", () => {
    const { adapter } = resolver();
    const { claims } = appClaims();
    const { paste } = setup(adapter, true, false, claims);

    expect(paste(deployUrl)).toBeFalsy();
    expect(claims.claim).not.toHaveBeenCalled();
  });
});

describe("public links in a composer with chips only", () => {
  const token = "N01MfVlgN4haVNtZwBffueq9_ERHNfz5iSJj7NRlVU6";
  const postLink = `https://shared.reintersect.com/post/${token}`;
  const conversation = "https://app.reintersect.com/circles/eng/conversation/post_1";
  const fullPost = {
    provider: "reintersect" as const,
    kind: "post" as const,
    access: "full" as const,
    identifier: "post_1",
    url: conversation,
    title: "Pricing review",
    description: null,
    circleId: "circle_1",
    circleName: "Eng",
    circleSlug: "eng",
    circleEmoji: null,
    authorMemberId: null,
    authorName: null,
    replyCount: 0,
    createdAt: "2026-10-01T00:00:00.000Z",
    lastActivityAt: null,
    decision: null,
  };

  const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

  const publicLinkAdapter = () => {
    const shared = Promise.withResolvers<typeof fullPost>();
    const adapter: ExternalReferenceAdapter = {
      onReferenceInserted: vi.fn(),
      resolve: vi.fn(() => Promise.reject(new Error("Unexpected lookup"))),
      resolvePublicLinkShare: vi.fn(() => shared.promise),
      scopeKey: vi.fn(() => "workspace-1"),
      settingsHref: () => undefined,
      accountSettingsHref: () => undefined,
    };

    return { adapter, shared };
  };

  it("turns a public post link into the chip of the post it names in this workspace", async () => {
    const { adapter, shared } = publicLinkAdapter();
    const { paste, content } = setup(adapter);

    expect(paste(postLink)).toBe(true);
    expect(content()?.[0]).toMatchObject({
      type: "text",
      marks: [{ type: "link", attrs: { href: postLink } }],
    });

    shared.resolve(fullPost);
    await settle();

    expect(adapter.resolvePublicLinkShare).toHaveBeenCalledExactlyOnceWith(postLink);
    expect(content()?.[0]).toMatchObject({
      type: "externalReference",
      attrs: { identifier: "post:post_1", url: conversation, title: "Pricing review" },
    });
    expect(adapter.onReferenceInserted).toHaveBeenCalledExactlyOnceWith({
      provider: "reintersect",
      source: "paste_url",
      display: "chip",
      url: conversation,
    });
  });

  it("leaves a public link as a link when it is not one the member can open", async () => {
    const { adapter, shared } = publicLinkAdapter();
    const { paste, content } = setup(adapter);

    paste(postLink);
    shared.reject(new Error("not found"));
    await settle();

    expect(content()?.[0]).toMatchObject({
      type: "text",
      marks: [{ type: "link", attrs: { href: postLink } }],
    });
    expect(adapter.onReferenceInserted).not.toHaveBeenCalled();
  });

  it.each([
    ["a chat message link", `https://shared.reintersect.com/message/${token}`],
    ["an embed link", `https://shared.reintersect.com/embed/post/${token}`],
  ])("leaves %s to the default paste", (_case, link) => {
    const { adapter } = publicLinkAdapter();
    const { paste } = setup(adapter);

    expect(paste(link)).toBeFalsy();
    expect(adapter.resolvePublicLinkShare).not.toHaveBeenCalled();
  });
});

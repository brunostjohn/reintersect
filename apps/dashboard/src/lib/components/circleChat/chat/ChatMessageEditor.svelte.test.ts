import type { IntegrationInsertTarget } from "@reintersect/tiptap-svelte";
import type { Editor, JSONContent } from "@tiptap/core";
import type { ReintersectMentionOptions } from "$lib/mentions/reintersectMention.svelte";
import { m } from "@reintersect/copy/messages";
import {
  callQuoteTurns,
  makeAgentBlockNode,
  makeCallQuoteNode,
  makePollNode,
  makeReferenceBlockNode,
  quoteNode,
  reintersectMentionNode,
} from "@reintersect/tiptap/isomorphic";
import { getIntegrationInsertTarget } from "@reintersect/tiptap-svelte";
import { Option } from "effect";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { editDrafts } from "$lib/stores/editDrafts.svelte";
import ChatMessageEditorHarness from "./ChatMessageEditorHarness.test.svelte";

interface SavedEdit {
  readonly messageId: string;
  readonly content: JSONContent;
  readonly confirmedRemovedPollIds?: ReadonlyArray<string>;
}

interface CircleConnection {
  complete: boolean;
  identity: { readonly live: boolean } | undefined;
}

const mocks = vi.hoisted(() => ({
  quotes: false,
  pane: false,
  edits: [] as SavedEdit[],
  connection: { complete: true, identity: undefined } as CircleConnection,
  offered: [] as ReintersectMentionOptions[],
  sealed: vi.fn(),
  target: undefined as IntegrationInsertTarget | undefined,
}));

vi.mock("@reintersect/tiptap-svelte", async (importOriginal) => {
  const { AgentBlock } = await import("@reintersect/tiptap/isomorphic");

  return {
    ...(await importOriginal<typeof import("@reintersect/tiptap-svelte")>()),
    AgentBlock: AgentBlock().baseNodeCreate(),
  };
});
vi.mock("./chatInteraction.svelte", async () => {
  const { useCircleChatReintersect } = await import(
    "$lib/components/chatSurface/circleReintersect.svelte"
  );

  return {
    useChatInteraction: () => ({
      surface: {
        get quotes() {
          return mocks.quotes;
        },
        get integrationTarget() {
          return mocks.target;
        },
        provideMentions: () => undefined,
        useReintersectMention: () =>
          useCircleChatReintersect({ teamId: () => "team-launch", pane: mocks.pane }),
        useEdit: () => (edit: SavedEdit) => {
          mocks.edits.push(edit);
        },
      },
    }),
  };
});
vi.mock("$lib/components/connect/circleConnection.svelte", () => ({
  useCircleConnection: () => mocks.connection,
}));
vi.mock("$lib/mentions/reintersectMention.svelte", () => ({
  provideReintersectMention: (options: ReintersectMentionOptions) => {
    mocks.offered.push(options);

    return { availability: "available" };
  },
  sealMentionPinnedItems: mocks.sealed,
}));

const OWN_WORDS = "On the record.";

const CHANGED_WORD = { from: OWN_WORDS.indexOf("record"), to: OWN_WORDS.indexOf("record") + 6 };

const CALL_TURNS = [
  { name: "Bruno St John", text: "So we agree, no launch before the audit." },
  { name: "Fabia", text: "Agreed. I'll book the auditor this week." },
] as const;

const CALL_QUOTE = makeCallQuoteNode({
  source: {
    kind: "call",
    id: "call-pair",
    postId: null,
    fromSeq: 4,
    toSeq: 6,
    startMs: 872_000,
    spokenAt: 1_790_000_872_000,
  },
  turns: CALL_TURNS,
});

const REPLY_QUOTE = quoteNode({
  source: { kind: "reply", id: "reply-1" },
  anchor: { exact: "brown fox", prefix: "The quick ", suffix: " jumps", start: 10 },
  content: [{ type: "paragraph", content: [{ type: "text", text: "brown fox" }] }],
});

const paragraph = (text: string): JSONContent => ({
  type: "paragraph",
  content: [{ type: "text", text }],
});

const cell = (type: "tableHeader" | "tableCell", text: string): JSONContent => ({
  type,
  attrs: { colspan: 1, rowspan: 1, colwidth: null, align: null },
  content: [paragraph(text)],
});

const TABLE: JSONContent = {
  type: "table",
  content: [
    { type: "tableRow", content: [cell("tableHeader", "Metric"), cell("tableHeader", "Q1")] },
    { type: "tableRow", content: [cell("tableCell", "Revenue"), cell("tableCell", "10")] },
  ],
};

const POLL = makePollNode({
  id: "poll-1",
  question: "When do we ship?",
  options: [
    { id: "option-1", label: "Thursday" },
    { id: "option-2", label: "Friday" },
  ],
  allowMultiple: false,
  closesAt: null,
  published: true,
});

const REFERENCE_BLOCK = makeReferenceBlockNode({
  provider: "github",
  identifier: "acme/repo#123",
  url: "https://github.com/acme/repo/pull/123",
  title: null,
});

const AGENT_BLOCK = makeAgentBlockNode({ kind: "decision", id: "decision-1" });

const UNKNOWN_BLOCK: JSONContent = { type: "hologram", attrs: { id: "hologram-1" } };

const REINTERSECT_MESSAGE: JSONContent = {
  type: "doc",
  content: [
    {
      type: "paragraph",
      content: [reintersectMentionNode(), { type: "text", text: " what did we agree?" }],
    },
  ],
};

const messageWith = (...quotes: readonly JSONContent[]): JSONContent => ({
  type: "doc",
  content: [...quotes, paragraph(OWN_WORDS)],
});

const messageHolding = (node: JSONContent): JSONContent => ({
  type: "doc",
  content: [paragraph("Before."), node, paragraph(OWN_WORDS)],
});

const mounted: Array<() => Promise<void>> = [];

const openRow = (content: JSONContent, poll?: unknown) => {
  const editKey = `message::${mounted.length}`;
  const target = document.createElement("div");

  document.body.append(target);
  editDrafts.start(editKey, content);

  const component = mount(ChatMessageEditorHarness, {
    target,
    props: { messageId: "message-1", editKey, poll },
  });

  flushSync();

  const closing: { done?: Promise<void> } = {};
  const close = () => {
    closing.done ??= unmount(component);

    return closing.done;
  };

  mounted.push(async () => {
    await close();
    editDrafts.cancel(editKey);
    target.remove();
  });

  return {
    target,
    editKey,
    close,
    surface: target.querySelector<HTMLElement & { editor?: Editor }>("[contenteditable=true]"),
  };
};

const open = (content: JSONContent, poll?: unknown) => {
  const { target, surface } = openRow(content, poll);

  if (!surface?.editor) throw new Error("Expected a mounted editor");

  return { target, editor: surface.editor };
};

const changeOneWord = (editor: Editor) => {
  const starts: number[] = [];

  editor.state.doc.descendants((node, position) => {
    if (node.isText && node.text === OWN_WORDS) starts.push(position);
  });

  const [start] = starts;

  if (start === undefined) throw new Error("Expected the message's own words in the editor");

  editor.view.dispatch(
    editor.state.tr.insertText("books", start + CHANGED_WORD.from, start + CHANGED_WORD.to),
  );
  flushSync();
};

const press = (root: ParentNode, label: string) => {
  const button = Array.from(root.querySelectorAll("button")).find(
    (candidate) => candidate.textContent?.trim() === label,
  );

  if (button === undefined) throw new Error(`Expected a button labelled "${label}"`);

  button.click();
  flushSync();
};

const save = (target: HTMLElement) =>
  press(target, m.circle_chat_stream_edit_save({ key: m.common_labels_enter_key() }));

const settle = async () => {
  await Promise.resolve();
  await Promise.resolve();
  flushSync();
};

const removePoll = (editor: Editor) => {
  const found: Array<{ readonly from: number; readonly to: number }> = [];

  editor.state.doc.descendants((node, position) => {
    if (node.type.name === "poll") found.push({ from: position, to: position + node.nodeSize });
  });

  const [poll] = found;

  if (poll === undefined) throw new Error("Expected a poll in the editor");

  editor.view.dispatch(editor.state.tr.delete(poll.from, poll.to));
  flushSync();
};

beforeEach(() => {
  const createRange = document.createRange.bind(document);

  vi.spyOn(document, "createRange").mockImplementation(() =>
    Object.assign(createRange(), {
      getClientRects: () => [new DOMRect(20, 20, 80, 20)],
      getBoundingClientRect: () => new DOMRect(20, 20, 80, 20),
    }),
  );
});

afterEach(async () => {
  for (const dispose of mounted.splice(0)) await dispose();

  vi.restoreAllMocks();
  mocks.quotes = false;
  mocks.pane = false;
  mocks.edits.length = 0;
  mocks.connection = { complete: true, identity: undefined };
  mocks.offered.length = 0;
  mocks.sealed.mockClear();
  mocks.target = undefined;
});

describe("ChatMessageEditor", () => {
  it("offers formatting for selected text and saves the applied mark", async () => {
    const { target, editor } = open(messageWith());

    editor.view.dom.focus();
    editor.commands.setTextSelection({ from: 1, to: 3 });
    await settle();

    const bold = await vi.waitFor(() => {
      const button = target.querySelector<HTMLButtonElement>(
        `[data-tiptap-bubble-menu="formatBubbleMenu"] button[aria-label="${m.editor_bubble_bold()}"]`,
      );

      expect(button).not.toBeNull();

      return button;
    });

    bold?.click();
    flushSync();
    save(target);

    expect(mocks.edits[0]?.content.content?.[0]?.content?.[0]).toEqual({
      type: "text",
      text: "On",
      marks: [{ type: "bold" }],
    });
  });

  it("keeps a 1:1 call quote byte-identical when a DM's own words are edited", () => {
    const { target, editor } = open(messageWith(CALL_QUOTE));

    changeOneWord(editor);
    save(target);

    const [quote, words] = mocks.edits[0]?.content.content ?? [];

    expect(mocks.edits).toHaveLength(1);
    expect(mocks.edits[0]?.messageId).toBe("message-1");
    expect(quote?.type).toBe("quote");
    expect(JSON.stringify(quote?.attrs)).toBe(JSON.stringify(CALL_QUOTE.attrs));
    expect(callQuoteTurns(quote ?? {})).toEqual(Option.some(CALL_TURNS));
    expect(words?.content?.[0]?.text).toBe("On the books.");
  });

  it("keeps a reply quote byte-identical when a circle message's own words are edited", () => {
    mocks.quotes = true;

    const { target, editor } = open(messageWith(REPLY_QUOTE));

    changeOneWord(editor);
    save(target);

    const [quote, words] = mocks.edits[0]?.content.content ?? [];

    expect(quote?.type).toBe("quote");
    expect(JSON.stringify(quote?.attrs)).toBe(JSON.stringify(REPLY_QUOTE.attrs));
    expect(words?.content?.[0]?.text).toBe("On the books.");
  });

  it("holds the quote in the editor as one block that cannot be typed into", () => {
    const { editor } = open(messageWith(CALL_QUOTE));
    const shown = editor.state.doc.firstChild;

    expect(shown?.type.name).toBe("quote");
    expect(shown?.isAtom).toBe(true);
    expect(shown?.textContent).toContain("no launch before the audit");
  });

  it("gives a DM message without a quote no quote node, and a circle message one", () => {
    const direct = open(messageWith());

    mocks.quotes = true;

    const circle = open(messageWith());

    expect(direct.editor.schema.nodes.quote).toBeUndefined();
    expect(circle.editor.schema.nodes.quote).toBeDefined();
  });

  it("always holds tables, and holds a poll only for a message that already has one", () => {
    const plain = open(messageWith());
    const polled = open(messageHolding(POLL));

    expect(plain.editor.schema.nodes.table).toBeDefined();
    expect(plain.editor.schema.nodes.poll).toBeUndefined();
    expect(polled.editor.schema.nodes.poll).toBeDefined();
  });

  it.each([
    ["a table", messageHolding(TABLE)],
    ["a poll", messageHolding(POLL)],
    ["a 1:1 call quote", messageHolding(CALL_QUOTE)],
    ["a reply quote", messageHolding(REPLY_QUOTE)],
    ["a reference block", messageHolding(REFERENCE_BLOCK)],
    ["an agent block", messageHolding(AGENT_BLOCK)],
    ["a Reintersect mention", REINTERSECT_MESSAGE],
  ])("saves a message holding %s unchanged when nothing is touched", (_kind, message) => {
    const { target } = open(message);

    save(target);

    expect(mocks.edits).toHaveLength(1);
    expect(mocks.edits[0]?.content).toEqual(message);
  });

  it("does not open on an empty document when the message holds a node it cannot hold", async () => {
    const message = messageHolding(UNKNOWN_BLOCK);
    const { target, editKey, surface, close } = openRow(message);

    expect(surface).toBeNull();
    expect(target.querySelector(".ProseMirror")).toBeNull();
    expect(target.textContent).toContain(m.circle_chat_stream_edit_unsupported());
    expect(editDrafts.get(editKey)).toEqual(message);

    await close();

    expect(editDrafts.get(editKey)).toEqual(message);
    expect(mocks.edits).toHaveLength(0);
  });

  it("inserts app blocks into the surface's circle or DM", () => {
    const { editor } = open(messageWith());
    const contexts =
      editor.extensionManager.extensions.find(({ name }) => name === "integrationBlock")?.options
        .contexts ?? new Map();

    expect(getIntegrationInsertTarget(contexts)).toBeUndefined();

    mocks.target = { kind: "circle", circleId: "team-launch", conversationId: "post-1" };

    expect(getIntegrationInsertTarget(contexts)).toEqual(mocks.target);

    mocks.target = { kind: "message", memberId: "member-partner" };

    expect(getIntegrationInsertTarget(contexts)).toEqual(mocks.target);
  });

  it("lets go of the edit from the notice without saving anything", () => {
    const { target, editKey } = openRow(messageHolding(UNKNOWN_BLOCK));

    press(target, m.common_actions_cancel());

    expect(editDrafts.has(editKey)).toBe(false);
    expect(mocks.edits).toHaveLength(0);
  });
});

describe("ChatMessageEditor removing a poll", () => {
  it("asks before removing a poll that has votes, then saves with the removal confirmed", async () => {
    const { target, editor } = open(messageHolding(POLL), { id: "poll-1", firstVotedAt: 1 });

    removePoll(editor);
    save(target);
    await settle();

    expect(mocks.edits).toHaveLength(0);
    expect(document.body.textContent).toContain(m.editor_poll_remove_title());

    press(document.body, m.editor_poll_remove_save());
    await settle();

    expect(mocks.edits).toHaveLength(1);
    expect(mocks.edits[0]?.confirmedRemovedPollIds).toEqual(["poll-1"]);
    expect(mocks.edits[0]?.content.content?.some(({ type }) => type === "poll")).toBe(false);
  });

  it("saves straight away when the removed poll has no votes", () => {
    const { target, editor } = open(messageHolding(POLL), { id: "poll-1", firstVotedAt: null });

    removePoll(editor);
    save(target);

    expect(mocks.edits).toHaveLength(1);
    expect(mocks.edits[0]?.confirmedRemovedPollIds).toEqual([]);
  });

  it("keeps a poll that was not touched without asking", () => {
    const message = messageHolding(POLL);
    const { target } = open(message, { id: "poll-1", firstVotedAt: 1 });

    save(target);

    expect(mocks.edits).toHaveLength(1);
    expect(mocks.edits[0]?.confirmedRemovedPollIds).toEqual([]);
    expect(mocks.edits[0]?.content).toEqual(message);
  });
});

describe("ChatMessageEditor @Reintersect mention", () => {
  const offered = () => {
    const [options] = mocks.offered;

    if (!options) throw new Error("The editor did not offer Reintersect");

    return options;
  };

  it("offers Reintersect while editing a circle chat message and reports the edit", () => {
    const { target } = open(messageWith());

    expect(mocks.offered).toHaveLength(1);
    expect(offered()).toMatchObject({ surface: "circle_chat", editing: true });
    expect(offered().hidden?.()).toBe(false);
    expect(mocks.sealed).toHaveBeenCalledOnce();
    expect(
      target.querySelector<HTMLElement>("[data-reintersect-mention]")?.dataset.reintersectMention,
    ).toBe("available");
  });

  it("reports the pane surface while editing in a conversation pane", () => {
    mocks.pane = true;

    open(messageWith());

    expect(offered()).toMatchObject({ surface: "circle_chat_pane", editing: true });
  });

  it("offers nothing while editing in a circle connected to Slack or Discord", () => {
    mocks.connection = { complete: true, identity: { live: true } };

    open(messageWith());

    expect(offered().hidden?.()).toBe(true);
  });

  it("offers nothing until the circle's connection is known", () => {
    mocks.connection = { complete: false, identity: undefined };

    open(messageWith());

    expect(offered().hidden?.()).toBe(true);
    expect(offered().resolved?.()).toBe(false);
  });

  it("offers Reintersect again once the circle's connection ended", () => {
    mocks.connection = { complete: true, identity: { live: false } };

    open(messageWith());

    expect(offered().hidden?.()).toBe(false);
  });
});

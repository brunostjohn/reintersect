import type { JSONContent } from "@tiptap/core";
import type {
  ComposerRestore,
  StagedComposer,
  StagedSend,
} from "$lib/components/chatSurface/staged/types";
import type { InlineReplyTarget } from "$lib/components/circleChat/types";
import { flushSync } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ADA } from "$lib/components/circleChat/primitives/primitiveStoryFixtures";
import { useChatComposerSend } from "./chatComposerSend.svelte";
import { ChatUpload } from "./chatUpload.svelte";

const world = vi.hoisted(() => ({
  queued: false,
  staged: [] as StagedSend[],
  composers: new Map<string, StagedComposer>(),
  sent: [] as Array<{ readonly id: string; readonly content: JSONContent }>,
}));

vi.mock("$lib/components/chatSurface/staged/stagedUploader.svelte", () => ({
  useStagedUploader: () => ({
    stage: (send: StagedSend) => world.staged.push(send),
    queues: () => world.queued,
    registerComposer: (key: string, composer: StagedComposer) => {
      world.composers.set(key, composer);

      return () => world.composers.delete(key);
    },
  }),
}));

vi.mock("$lib/components/circleChat/chat/chatInteraction.svelte", () => ({
  useChatInteraction: () => ({
    surface: {
      stagedTarget: { kind: "circle", teamId: "team-launch", postId: undefined },
      useSend: () => (input: { readonly id: string; readonly content: JSONContent }) =>
        world.sent.push(input),
    },
  }),
}));

vi.mock("@reintersect/tiptap-svelte", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getDocStatus: (doc: { readonly empty: boolean }) => ({ ready: !doc.empty, isEmpty: doc.empty }),
  trimJsonContent: (content: JSONContent) => content,
}));

const TYPED: JSONContent = {
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text: "Deck attached" }] }],
};

const ADA_REPLY: InlineReplyTarget = {
  kind: "message",
  messageId: "message-ada",
  streamEntryId: null,
  author: ADA,
  snippet: "Send the deck?",
  attachmentCount: 0,
};

const upload = (name: string) =>
  new ChatUpload({
    localId: `local-${name}`,
    kind: "file",
    file: new File(["pdf"], name, { type: "application/pdf" }),
    fileName: name,
    mimeType: "application/pdf",
    fileSize: 3,
  });

interface ComposerState {
  text: JSONContent;
  uploads: ChatUpload[];
  ready: boolean;
  failed: boolean;
}

const mountSend = (initial: Partial<ComposerState> = {}) => {
  const state: ComposerState = { text: TYPED, uploads: [], ready: true, failed: false, ...initial };
  const tiptap = {
    get editor() {
      return { state: { doc: { empty: (state.text.content ?? []).length === 0 } } };
    },
    getJSON: () => state.text,
    isAttached: true,
    get isBlank() {
      return (state.text.content ?? []).length === 0;
    },
    setContent: vi.fn((content: JSONContent) => {
      state.text = content;
    }),
    clear: vi.fn(() => {
      state.text = { type: "doc", content: [] };
    }),
  };
  const attachments = {
    get hasFailed() {
      return state.failed;
    },
    get hasAttachments() {
      return state.uploads.length > 0;
    },
    get isReady() {
      return state.ready;
    },
    take: () => {
      const taken = state.uploads;
      state.uploads = [];

      return taken;
    },
    putBack: vi.fn((returned: ReadonlyArray<ChatUpload>) => {
      state.uploads = [...returned, ...state.uploads];
    }),
    release: vi.fn(),
  };
  const onDispatched = vi.fn();
  const holder: { sender?: ReturnType<typeof useChatComposerSend> } = {};
  const cleanup = $effect.root(() => {
    holder.sender = useChatComposerSend({
      target: () => ({ replyTarget: ADA_REPLY }),
      composerKey: () => "circleChat:team-launch",
      tiptap: tiptap as never,
      attachments: attachments as never,
      onDispatched,
    });
  });

  flushSync();

  const { sender } = holder;
  if (sender === undefined) throw new Error("Expected the composer sender");

  return { sender, state, tiptap, attachments, onDispatched, cleanup };
};

afterEach(() => {
  world.queued = false;
  world.staged.length = 0;
  world.composers.clear();
  world.sent.length = 0;
});

describe("useChatComposerSend", () => {
  it("sends a staged message at once while attachments are still uploading", () => {
    const deck = upload("deck.pdf");
    const { sender, tiptap, onDispatched, cleanup } = mountSend({ uploads: [deck], ready: false });

    expect(sender.canSend()).toBe(true);
    expect(sender.sendDraft()).toBe(true);

    expect(world.sent).toEqual([]);
    expect(world.staged).toHaveLength(1);
    expect(world.staged[0]).toMatchObject({
      target: { kind: "circle", teamId: "team-launch" },
      composerKey: "circleChat:team-launch",
      body: TYPED,
      replyToMessageId: "message-ada",
      memo: false,
    });
    expect(world.staged[0]?.uploads).toEqual([deck]);
    expect(tiptap.clear).toHaveBeenCalledOnce();
    expect(onDispatched).toHaveBeenCalledOnce();
    cleanup();
  });

  it("sends exactly as before when every attachment has already uploaded", () => {
    const { sender, cleanup } = mountSend();

    sender.sendDraft();

    expect(world.staged).toEqual([]);
    expect(world.sent.map(({ content }) => content)).toEqual([TYPED]);
    cleanup();
  });

  it("stages a ready message behind your upload that is still sending to this destination", () => {
    const { sender, cleanup } = mountSend();

    world.queued = true;
    sender.sendDraft();

    expect(world.sent).toEqual([]);
    expect(world.staged).toHaveLength(1);
    expect(world.staged[0]).toMatchObject({ body: TYPED, uploads: [], memo: false });
    cleanup();
  });

  it("holds Send while an attachment failed so it can be retried or removed first", () => {
    const { sender, cleanup } = mountSend({ uploads: [upload("deck.pdf")], failed: true });

    expect(sender.canSend()).toBe(false);
    expect(sender.sendDraft()).toBe(false);
    expect(world.staged).toEqual([]);
    cleanup();
  });

  it("registers its destination and takes a restore back while blank", () => {
    const { tiptap, attachments, cleanup } = mountSend({ text: { type: "doc", content: [] } });
    const composer = world.composers.get("circleChat:team-launch");
    const deck = upload("deck.pdf");
    const restore: ComposerRestore = { body: TYPED, uploads: [deck] };

    expect(composer?.isBlank()).toBe(true);

    composer?.restore(restore);

    expect(tiptap.setContent).toHaveBeenCalledWith(TYPED);
    expect(attachments.putBack).toHaveBeenCalledWith([deck]);

    cleanup();

    expect(world.composers.has("circleChat:team-launch")).toBe(false);
  });

  it("stages a voice memo on its own with no text", () => {
    const { sender, cleanup } = mountSend();

    sender.sendMemo({
      recording: {
        file: new File(["voice"], "Voice memo.webm", { type: "audio/webm" }),
        durationMs: 4200,
        peaks: [0.4, 0.9],
        mimeType: "audio/webm",
      },
      replyTarget: ADA_REPLY,
    });

    expect(world.staged).toHaveLength(1);
    expect(world.staged[0]).toMatchObject({
      body: { type: "doc", content: [] },
      replyToMessageId: "message-ada",
      memo: true,
    });
    expect(world.staged[0]?.uploads.map(({ kind, source }) => [kind, source.voice])).toEqual([
      ["voice", { durationMs: 4200, peaks: [0.4, 0.9], mimeType: "audio/webm" }],
    ]);
    cleanup();
  });
});

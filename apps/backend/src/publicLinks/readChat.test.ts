import type { ConnectViewAuthor, ConnectViewResources } from "@reintersect/effect/schema";
import type {
  PublicChatCard,
  PublicChatConversationPayload,
  PublicChatItem,
  PublicChatMessage,
} from "@reintersect/effect/types";
import { DateTime, HashSet } from "effect";
import { describe, expect, it } from "vitest";
import {
  chatConversationIds,
  chatMessageIds,
  pruneChatConversation,
  pruneChatMessage,
} from "./readChat";

const AT = DateTime.unsafeMake("2026-10-09T14:00:00.000Z");

const AUTHOR: ConnectViewAuthor = {
  id: "member_1",
  name: "Ana Kim",
  avatarUrl: null,
  kind: "member",
  workspaceName: "Acme",
  peerKind: null,
};

const QUOTE = {
  visible: true,
  authorName: "Ana Kim",
  authorAvatarUrl: null,
  viewerPath: "",
  sourceKind: "reply",
  content: null,
  createdAt: null,
  editedAt: null,
} as const;

const DECISION_RESOURCE = {
  document: { type: "doc", content: [] },
  title: "Ship it",
  status: "current",
  decidedAt: AT,
  owners: [],
} as const;

const resources = (quoted: ReadonlyArray<string>): ConnectViewResources => ({
  files: {},
  videos: {},
  customEmoji: {},
  mentions: {},
  quotes: Object.fromEntries(quoted.map((id) => [`reply:${id}`, QUOTE])),
  references: {},
  referenceWhy: {},
  decisions: { decision_1: DECISION_RESOURCE },
  textReactions: {},
  slack: {},
  chat: {},
  screenStudio: {},
  calls: {},
  integrationBlocks: {},
});

const replyQuote = (id: string, excerpt: string) => ({
  type: "quote",
  attrs: {
    source: { kind: "reply", id },
    anchor: { exact: excerpt, prefix: "", suffix: "", start: 0 },
  },
  content: [{ type: "paragraph", content: [{ type: "text", text: excerpt }] }],
});

const FILE = {
  kind: "file",
  name: "notes.pdf",
  mimeType: "application/pdf",
  size: 1024,
  url: "https://files.example/notes.pdf",
} as const;

const VIDEO = {
  status: "Ready",
  playbackId: null,
  tokens: null,
  expiresAt: null,
  posterUrl: null,
  viewerPath: "",
} as const;

const message = (id: string, replyToId?: string): PublicChatMessage => ({
  id,
  author: AUTHOR,
  createdAt: AT,
  editedAt: null,
  content: { type: "doc", content: [] },
  fileIds: [],
  gif: false,
  replyTo:
    replyToId === undefined
      ? null
      : {
          _tag: "message",
          messageId: replyToId,
          author: AUTHOR,
          snippet: "Thursday?",
          attachmentCount: 0,
          onPage: true,
        },
  reactions: [],
  cards: [],
});

const item = (wire: PublicChatMessage): PublicChatItem => ({ _tag: "message", ...wire });

const CARD: PublicChatCard = {
  id: "post_1",
  title: "Pricing",
  whereStands: null,
  lineShown: true,
  status: { phase: "decided", engaged: true, label: null, icon: null, waitingOn: [] },
  agreed: null,
  decision: { id: "decision_1", title: "Ship it", summary: "", resolvedAt: AT, url: "" },
  openQuestions: [
    { messageId: "kept", askedBy: AUTHOR, text: "Who tells support?" },
    { messageId: "gone", askedBy: AUTHOR, text: "Who owns copy?" },
  ],
  people: [AUTHOR],
  startedBy: AUTHOR,
  startedAt: AT,
  lastMessageAt: AT,
  messageCount: 3,
};

const WHOLE: PublicChatConversationPayload = {
  shape: "whole",
  card: CARD,
  opening: null,
  items: [
    item(message("kept")),
    item(message("gone")),
    item(message("orphan", "gone")),
    { _tag: "decision", id: "event_1", at: AT, decisionId: "decision_1", title: "Ship it" },
  ],
  omitted: 0,
  resources: resources(["kept", "gone"]),
};

const LIVE = HashSet.make("kept", "orphan");

const STILL_HERE = { live: LIVE, filed: LIVE };

describe("chat snapshots at read time", () => {
  it("checks every message, reply target, open question and quoted message", () => {
    expect(new Set(chatConversationIds(WHOLE))).toStrictEqual(new Set(["kept", "gone", "orphan"]));
    expect(
      chatMessageIds({
        message: message("orphan", "gone"),
        conversation: null,
        resources: resources(["kept"]),
      }),
    ).toStrictEqual(["gone", "kept"]);
  });

  it("drops deleted messages, their reply lines, questions and quotes from a whole conversation", () => {
    const pruned = pruneChatConversation(WHOLE, { ...STILL_HERE, decisionRemoved: false });

    expect(pruned.shape === "whole" && pruned.items.map((entry) => entry.id)).toStrictEqual([
      "kept",
      "orphan",
      "event_1",
    ]);
    expect(pruned.shape === "whole" && pruned.items[1]).toMatchObject({
      replyTo: { _tag: "unavailable" },
    });
    expect(pruned.card.messageCount).toBe(2);
    expect(pruned.card.openQuestions.map(({ messageId }) => messageId)).toStrictEqual(["kept"]);
    expect(pruned.resources.quotes).toMatchObject({
      "reply:kept": { visible: true },
      "reply:gone": { visible: false },
    });
    expect(pruned.card.decision?.id).toBe("decision_1");
  });

  it("drops a Decision that was removed after the snapshot, from both shapes", () => {
    const whole = pruneChatConversation(WHOLE, { ...STILL_HERE, decisionRemoved: true });
    const outcome = pruneChatConversation(
      { shape: "outcome", card: CARD, resources: resources([]) },
      { ...STILL_HERE, decisionRemoved: true },
    );

    expect(whole.card.decision).toBeNull();
    expect(whole.resources.decisions).toStrictEqual({});
    expect(whole.shape === "whole" && whole.items.some(({ _tag }) => _tag === "decision")).toBe(
      false,
    );
    expect(outcome.card.decision).toBeNull();
    expect(outcome.card.openQuestions).toHaveLength(1);
  });

  it("turns a shared message's reply line unavailable once its target is deleted", () => {
    const payload = {
      message: message("orphan", "gone"),
      conversation: null,
      resources: resources([]),
    };

    expect(pruneChatMessage(payload, LIVE).message.replyTo).toStrictEqual({ _tag: "unavailable" });
    expect(pruneChatMessage(payload, HashSet.make("gone")).message.replyTo).toMatchObject({
      _tag: "message",
      messageId: "gone",
    });
  });

  it("drops a message moved out of the conversation with its files, reactions and quotes", () => {
    const moved = { ...message("moved"), fileIds: ["file_moved"] };
    const kept = {
      ...message("kept"),
      fileIds: ["file_kept"],
      content: { type: "doc", content: [replyQuote("moved", "Moved line")] },
    };
    const payload: PublicChatConversationPayload = {
      ...WHOLE,
      items: [item(kept), item(moved), item(message("answer", "moved"))],
      resources: {
        ...resources(["moved"]),
        files: { file_kept: FILE, file_moved: FILE },
        videos: { file_moved: VIDEO },
        textReactions: { kept: [], moved: [] },
        referenceWhy: { kept: {}, moved: {} },
      },
    };

    const pruned = pruneChatConversation(payload, {
      live: HashSet.make("kept", "moved", "answer"),
      filed: HashSet.make("kept", "answer"),
      decisionRemoved: false,
    });

    expect(pruned.shape === "whole" && pruned.items.map((entry) => entry.id)).toStrictEqual([
      "kept",
      "answer",
    ]);
    expect(pruned.shape === "whole" && pruned.items[1]).toMatchObject({
      replyTo: { _tag: "unavailable" },
    });
    expect(pruned.shape === "whole" && pruned.items[0]).toMatchObject({
      content: { content: [{ type: "blockquote" }] },
    });
    expect(Object.keys(pruned.resources.files)).toStrictEqual(["file_kept"]);
    expect(pruned.resources.videos).toStrictEqual({});
    expect(Object.keys(pruned.resources.textReactions)).toStrictEqual(["kept"]);
    expect(Object.keys(pruned.resources.referenceWhy)).toStrictEqual(["kept"]);
    expect(pruned.resources.quotes["reply:moved"]).toStrictEqual({ visible: false });
    expect(JSON.stringify(pruned)).not.toContain("Moved line");
  });

  it("keeps an outcome's Decision but drops its quotes of messages no longer shared", () => {
    const decision = {
      ...DECISION_RESOURCE,
      document: {
        type: "doc",
        content: [replyQuote("kept", "Thursday works"), replyQuote("gone", "Ask legal")],
      },
    };
    const outcome = pruneChatConversation(
      {
        shape: "outcome",
        card: CARD,
        resources: { ...resources(["kept", "gone"]), decisions: { decision_1: decision } },
      },
      { ...STILL_HERE, decisionRemoved: false },
    );

    expect(outcome.card.decision?.id).toBe("decision_1");
    expect(outcome.card.openQuestions).toStrictEqual([
      { messageId: "kept", askedBy: AUTHOR, text: "Who tells support?" },
    ]);
    expect(outcome.resources.decisions.decision_1?.document).toMatchObject({
      content: [{ type: "quote" }, { type: "blockquote" }],
    });
    expect(outcome.resources.quotes["reply:gone"]).toStrictEqual({ visible: false });
    expect(JSON.stringify(outcome)).not.toContain("Ask legal");
  });
});

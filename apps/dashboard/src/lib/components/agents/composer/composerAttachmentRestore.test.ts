import type { AgentAttachment } from "$lib/effect";
import type { ComposerAttachment } from "./composerAttachments.svelte";
import { describe, expect, it } from "vitest";
import { mergeRestoredAttachments } from "./composerAttachmentRestore";

const attachment = (overrides: Partial<AgentAttachment> & { id: string }): AgentAttachment => ({
  userMessageId: "message-one",
  fileName: `${overrides.id}.png`,
  mimeType: "image/png",
  fileSize: 128,
  source: "picker",
  status: "uploaded",
  ...overrides,
});

const railItem = (overrides: Partial<ComposerAttachment> = {}): ComposerAttachment => ({
  localId: "local-one",
  conversationId: "conversation-one",
  userMessageId: "composer-message",
  fileName: "in-flight.png",
  mimeType: "image/png",
  fileSize: 64,
  source: "picker",
  status: "uploading",
  progress: 42,
  ...overrides,
});

const merge = (
  options: Omit<
    Parameters<typeof mergeRestoredAttachments>[0],
    "conversationId" | "inFlightUserMessageIds"
  > & {
    conversationId?: string;
    inFlightUserMessageIds?: ReadonlySet<string>;
  },
) =>
  mergeRestoredAttachments({
    conversationId: "conversation-one",
    inFlightUserMessageIds: new Set<string>(),
    ...options,
  });

describe("mergeRestoredAttachments", () => {
  it("adopts the newest restored group and maps finalized rows to uploaded", () => {
    const merged = merge({
      current: [],
      restored: [
        attachment({ id: "older", userMessageId: "message-zero" }),
        attachment({ id: "newer", userMessageId: "message-one", status: "finalized" }),
      ],
      currentUserMessageId: "composer-message",
    });

    expect(merged.userMessageId).toBe("message-one");
    expect(merged.items).toStrictEqual([
      {
        localId: "newer",
        conversationId: "conversation-one",
        userMessageId: "message-one",
        id: "newer",
        fileName: "newer.png",
        mimeType: "image/png",
        fileSize: 128,
        source: "picker",
        status: "uploaded",
        progress: 100,
      },
    ]);
    expect(merged.discarded).toStrictEqual([]);
  });

  it("maps a pending row to a failed tile so it can be removed or retried", () => {
    const merged = merge({
      current: [],
      restored: [attachment({ id: "half-uploaded", status: "pending" })],
      currentUserMessageId: "composer-message",
    });

    expect(merged.items[0]?.status).toBe("failed");
    expect(merged.items[0]?.progress).toBe(0);
  });

  it("rewrites an agent-sourced row as a picker attachment", () => {
    const merged = merge({
      current: [],
      restored: [attachment({ id: "published", source: "agent" })],
      currentUserMessageId: "composer-message",
    });

    expect(merged.items[0]?.source).toBe("picker");
  });

  it("keeps in-flight local items instead of adopting a restored group", () => {
    const inFlight = railItem();

    const merged = merge({
      current: [inFlight],
      restored: [attachment({ id: "restored" })],
      currentUserMessageId: "composer-message",
    });

    expect(merged.items).toStrictEqual([inFlight]);
    expect(merged.userMessageId).toBe("composer-message");
    expect(merged.discarded).toStrictEqual([]);
  });

  it("drops rail items from another conversation and adopts the target's group", () => {
    const foreign = railItem({ localId: "foreign", conversationId: "conversation-two" });

    const merged = merge({
      current: [foreign],
      restored: [attachment({ id: "restored" })],
      currentUserMessageId: "composer-message",
    });

    expect(merged.items.map(({ id }) => id)).toStrictEqual(["restored"]);
    expect(merged.userMessageId).toBe("message-one");
    expect(merged.discarded).toStrictEqual([foreign]);
  });

  it("reports rail items from another conversation when nothing was restored", () => {
    const foreign = railItem({ localId: "foreign", conversationId: "conversation-two" });

    const merged = merge({
      current: [foreign],
      restored: [],
      currentUserMessageId: "composer-message",
    });

    expect(merged.items).toStrictEqual([]);
    expect(merged.userMessageId).toBe("composer-message");
    expect(merged.discarded).toStrictEqual([foreign]);
  });

  it("stamps an adopted group with the conversation it was restored for", () => {
    const merged = merge({
      current: [],
      restored: [attachment({ id: "restored" })],
      currentUserMessageId: "composer-message",
      conversationId: "conversation-three",
    });

    expect(merged.items.map((item) => item.conversationId)).toStrictEqual(["conversation-three"]);
  });

  it("keeps the composer message id when nothing was restored", () => {
    const merged = merge({
      current: [],
      restored: [],
      currentUserMessageId: "composer-message",
    });

    expect(merged.items).toStrictEqual([]);
    expect(merged.userMessageId).toBe("composer-message");
  });
  it("ignores a restored group whose message is still in flight", () => {
    const merged = merge({
      current: [],
      restored: [
        attachment({ id: "sent-one", userMessageId: "message-sent" }),
        attachment({ id: "sent-two", userMessageId: "message-sent" }),
      ],
      currentUserMessageId: "composer-message",
      inFlightUserMessageIds: new Set(["message-sent"]),
    });

    expect(merged.items).toStrictEqual([]);
    expect(merged.userMessageId).toBe("composer-message");
  });

  it("falls back to the newest group that is not in flight", () => {
    const merged = merge({
      current: [],
      restored: [
        attachment({ id: "older", userMessageId: "message-older" }),
        attachment({ id: "sent", userMessageId: "message-sent" }),
      ],
      currentUserMessageId: "composer-message",
      inFlightUserMessageIds: new Set(["message-sent"]),
    });

    expect(merged.items.map(({ id }) => id)).toStrictEqual(["older"]);
    expect(merged.userMessageId).toBe("message-older");
  });
});

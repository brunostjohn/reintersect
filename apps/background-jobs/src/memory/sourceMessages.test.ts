import type { RenderedMemoryEntry } from "#memory/types";
import { HashMap } from "effect";
import { describe, expect, it } from "vitest";
import { assignMemoryMessageHandles } from "#memory/sourceMessages";

const entry = (sortPath: string, placement: RenderedMemoryEntry["placement"]) =>
  ({
    placement,
    eventId: `${sortPath}-event`,
    sortPath,
    role: "person",
    authorMemberId: "member-1",
    servingRequestOfMemberId: null,
    observedOn: "2026-09-14T09:00:00.000Z",
    context: false,
    evidenceFor: null,
    repositoryHandle: null,
    text: `Message ${sortPath}`,
    identity: {
      kind: "agentConversation",
      conversationId: "conversation-1",
      messageId: null,
      eventId: `${sortPath}-event`,
      authorMemberId: "member-1",
    },
  }) satisfies RenderedMemoryEntry;

describe("assignMemoryMessageHandles", () => {
  it("keeps the prior tail out of the new messages and their citations", () => {
    const handles = assignMemoryMessageHandles({
      entries: [entry("a1", "prior"), entry("a2", "prior"), entry("a3", "new")],
      evidence: [],
      handleByMemberId: HashMap.make(["member-1", "m1"]),
    });

    expect(handles.priorMessages.map(({ from, handle, text }) => [handle, from, text])).toEqual([
      ["p1", "m1", "Message a1"],
      ["p2", "m1", "Message a2"],
    ]);
    expect(handles.newMessages.map(({ handle, text }) => [handle, text])).toEqual([
      ["s1", "Message a3"],
    ]);
    expect(handles.messageIds.map(({ handle }) => handle)).toEqual(["s1"]);
  });
});

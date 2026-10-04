import type { CallChatMessage } from "$lib/components/calls/types";
import { describe, expect, it } from "vitest";
import { CALL_CHAT_CAP, chatAuthorOf, hasReacted, reduceCallChat, sameAuthor } from "./callChat";

const doc = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

const message = (id: string, createdAt: number, text = id): CallChatMessage => ({
  id,
  participantId: "participant-a",
  kind: "member",
  memberId: "member-a",
  name: "Ada",
  image: null,
  imageTransformedAt: null,
  body: doc(text),
  createdAt,
  reactions: [],
});

describe("reduceCallChat", () => {
  it("merges history, dedupes by id and orders by createdAt", () => {
    const state = reduceCallChat([message("b", 2)], {
      type: "history",
      messages: [message("c", 3), message("a", 1), message("b", 2)],
    });

    expect(state.map(({ id }) => id)).toEqual(["a", "b", "c"]);
  });

  it("appends received messages once", () => {
    const once = reduceCallChat([], { type: "received", message: message("a", 1) });
    const twice = reduceCallChat(once, { type: "received", message: message("a", 1) });

    expect(twice).toHaveLength(1);
  });

  it("replaces an optimistic message on confirmation", () => {
    const pending = reduceCallChat([], {
      type: "sent_optimistic",
      message: message("pending:1", 5, "hello"),
    });

    expect(pending[0]?.pending).toBe(true);

    const confirmed = reduceCallChat(pending, {
      type: "confirmed",
      tempId: "pending:1",
      message: message("real", 6, "hello"),
    });

    expect(confirmed.map(({ id }) => id)).toEqual(["real"]);
  });

  it("drops the optimistic echo when the broadcast arrives first", () => {
    const pending = reduceCallChat([], {
      type: "sent_optimistic",
      message: message("pending:1", 5, "hello"),
    });
    const received = reduceCallChat(pending, {
      type: "received",
      message: message("real", 6, "hello"),
    });
    const confirmed = reduceCallChat(received, {
      type: "confirmed",
      tempId: "pending:1",
      message: message("real", 6, "hello"),
    });

    expect(received.map(({ id }) => id)).toEqual(["real"]);
    expect(confirmed.map(({ id }) => id)).toEqual(["real"]);
  });

  const external = (id: string, participantId: string): CallChatMessage => ({
    ...message(id, 5, "hello"),
    kind: "external",
    memberId: null,
    participantId,
    name: "Dana",
  });

  it("drops the optimistic echo of a message sent from a connected workspace", () => {
    const pending = reduceCallChat([], {
      type: "sent_optimistic",
      message: external("pending:1", "participant-row-7"),
    });
    const received = reduceCallChat(pending, {
      type: "received",
      message: { ...external("real", "participant-row-7"), workspaceName: "Rocicorp" },
    });

    expect(received.map(({ id }) => id)).toEqual(["real"]);
  });

  it("keeps two people from connected workspaces apart when they share a name", () => {
    const pending = reduceCallChat([], {
      type: "sent_optimistic",
      message: external("pending:1", "participant-row-7"),
    });
    const received = reduceCallChat(pending, {
      type: "received",
      message: { ...external("other", "participant-row-9"), workspaceName: "Acme" },
    });

    expect(received.map(({ id }) => id)).toEqual(["pending:1", "other"]);
    expect(sameAuthor(external("a", "participant-row-7"), external("b", "participant-row-9"))).toBe(
      false,
    );
  });

  it("keeps the optimistic message when someone else sends the same body", () => {
    const pending = reduceCallChat([], {
      type: "sent_optimistic",
      message: message("pending:1", 5, "hello"),
    });
    const received = reduceCallChat(pending, {
      type: "received",
      message: {
        ...message("other", 6, "hello"),
        participantId: "participant-b",
        memberId: "member-b",
      },
    });

    expect(received.map(({ id }) => id)).toEqual(["pending:1", "other"]);
  });

  it("matches a member's optimistic message by member even though its id is the room identity", () => {
    const pending = reduceCallChat([], {
      type: "sent_optimistic",
      message: { ...message("pending:1", 5, "hello"), participantId: "member:member-a" },
    });
    const received = reduceCallChat(pending, {
      type: "received",
      message: message("real", 6, "hello"),
    });

    expect(received.map(({ id }) => id)).toEqual(["real"]);
  });

  it("derives the sending author from the room identity", () => {
    expect(
      chatAuthorOf({
        identity: "member:member-a",
        participantId: undefined,
        self: { name: "Ada", image: "https://img/ada.png", imageTransformedAt: 1000 },
      }),
    ).toEqual({
      participantId: "member:member-a",
      kind: "member",
      memberId: "member-a",
      name: "Ada",
      image: "https://img/ada.png",
      imageTransformedAt: 1000,
    });
    expect(
      chatAuthorOf({ identity: "guest:participant-g", participantId: undefined, self: undefined }),
    ).toEqual({
      participantId: "participant-g",
      kind: "guest",
      memberId: null,
      name: "You",
      image: null,
      imageTransformedAt: null,
    });
  });

  it("stamps the sending author with the participant the join grant named", () => {
    expect(
      chatAuthorOf({
        identity: "external:actor-dana",
        participantId: "participant-row-7",
        self: { name: "Dana", image: null },
      }),
    ).toMatchObject({ participantId: "participant-row-7", kind: "external", memberId: null });
  });

  it("marks failures and retries", () => {
    const pending = reduceCallChat([], {
      type: "sent_optimistic",
      message: message("pending:1", 5),
    });
    const failed = reduceCallChat(pending, { type: "failed", tempId: "pending:1" });
    const retried = reduceCallChat(failed, { type: "retried", tempId: "pending:1" });

    expect(failed[0]).toMatchObject({ pending: false, failed: true });
    expect(retried[0]).toMatchObject({ pending: true, failed: false });
  });

  it("keeps the newest messages under the cap", () => {
    const messages = Array.from({ length: CALL_CHAT_CAP + 20 }, (_, index) =>
      message(`m${index}`, index),
    );
    const state = reduceCallChat([], { type: "history", messages });

    expect(state).toHaveLength(CALL_CHAT_CAP);
    expect(state[0]?.id).toBe("m20");
  });

  describe("reactions", () => {
    const seeded = [message("m1", 1)];
    const toggle = (identity: string, emoji = "🎉") =>
      ({ type: "reaction_toggled", messageId: "m1", identity, emoji }) as const;

    it("toggles the viewer's reaction on and off", () => {
      const added = reduceCallChat(seeded, toggle("member:me"));
      const removed = reduceCallChat(added, toggle("member:me"));

      expect(added[0]?.reactions).toEqual([{ emoji: "🎉", count: 1, identities: ["member:me"] }]);
      expect(hasReacted(added[0] as CallChatMessage, { identity: "member:me", emoji: "🎉" })).toBe(
        true,
      );
      expect(removed[0]?.reactions).toEqual([]);
    });

    it("ignores the relayed echo of the viewer's own optimistic reaction", () => {
      const added = reduceCallChat(seeded, toggle("member:me"));
      const echoed = reduceCallChat(added, {
        type: "reaction_changed",
        change: {
          messageId: "m1",
          identity: "member:me",
          emoji: "🎉",
          action: "added",
          customEmoji: [],
        },
      });

      expect(echoed[0]?.reactions).toEqual([{ emoji: "🎉", count: 1, identities: ["member:me"] }]);
    });

    it("counts other people's reactions next to the viewer's", () => {
      const mine = reduceCallChat(seeded, toggle("member:me"));
      const theirs = reduceCallChat(mine, {
        type: "reaction_changed",
        change: {
          messageId: "m1",
          identity: "guest:g",
          emoji: "🎉",
          action: "added",
          customEmoji: [],
        },
      });
      const gone = reduceCallChat(theirs, {
        type: "reaction_changed",
        change: {
          messageId: "m1",
          identity: "guest:g",
          emoji: "🎉",
          action: "removed",
          customEmoji: [],
        },
      });

      expect(theirs[0]?.reactions).toEqual([
        { emoji: "🎉", count: 2, identities: ["member:me", "guest:g"] },
      ]);
      expect(gone[0]?.reactions).toEqual([{ emoji: "🎉", count: 1, identities: ["member:me"] }]);
    });

    it("learns the legend of a relayed custom reaction once", () => {
      const legend = {
        id: "emoji-1",
        name: "shipit",
        image: "emoji/shipit.png",
        imageTransformedAt: null,
        animated: false,
        deleted: false,
      };
      const change = {
        messageId: "m1",
        identity: "guest:g",
        emoji: "custom:emoji-1",
        customEmoji: [legend],
      };
      const added = reduceCallChat(seeded, {
        type: "reaction_changed",
        change: { ...change, action: "added" },
      });
      const again = reduceCallChat(added, {
        type: "reaction_changed",
        change: { ...change, identity: "member:me", action: "added" },
      });

      expect(added[0]?.customEmoji).toEqual([legend]);
      expect(again[0]?.customEmoji).toEqual([legend]);
      expect(again[0]?.reactions).toEqual([
        { emoji: "custom:emoji-1", count: 2, identities: ["guest:g", "member:me"] },
      ]);
    });

    it("rolls a failed toggle back and adopts the server summary on success", () => {
      const optimistic = reduceCallChat(seeded, toggle("member:me", "👍"));
      const rolledBack = reduceCallChat(optimistic, toggle("member:me", "👍"));
      const settled = reduceCallChat(optimistic, {
        type: "reactions_settled",
        messageId: "m1",
        reactions: [{ emoji: "👍", count: 2, identities: ["guest:g", "member:me"] }],
      });

      expect(rolledBack[0]?.reactions).toEqual([]);
      expect(settled[0]?.reactions).toEqual([
        { emoji: "👍", count: 2, identities: ["guest:g", "member:me"] },
      ]);
    });
  });

  it("keeps a refusal reason on a failed message until it is retried", () => {
    const pending = reduceCallChat([], {
      type: "sent_optimistic",
      message: message("pending:1", 5),
    });
    const failed = reduceCallChat(pending, {
      type: "failed",
      tempId: "pending:1",
      refusedReason: "quote",
    });
    const retried = reduceCallChat(failed, { type: "retried", tempId: "pending:1" });

    expect(failed[0]).toMatchObject({ failed: true, refusedReason: "quote" });
    expect(retried[0]?.refusedReason).toBeUndefined();
  });
});

import type { CallChatCustomEmoji } from "@reintersect/effect/schema";
import { describe, expect, it } from "vitest";
import { GuestCustomEmojiAdapter } from "./guestCustomEmojiAdapter.svelte";

const SHIPIT: CallChatCustomEmoji = {
  id: "emoji-1",
  name: "shipit",
  image: "https://cdn.test/emoji/shipit.png",
  imageTransformedAt: null,
  animated: false,
  deleted: false,
};

const PARROT: CallChatCustomEmoji = {
  id: "emoji-2",
  name: "party-parrot",
  image: "https://cdn.test/emoji/parrot.gif",
  imageTransformedAt: null,
  animated: true,
  deleted: false,
};

describe("GuestCustomEmojiAdapter", () => {
  it("resolves every legend entry the messages carry by id and by name", () => {
    const adapter = new GuestCustomEmojiAdapter(() => [
      { customEmoji: [SHIPIT] },
      { customEmoji: [SHIPIT, PARROT] },
      {},
    ]);

    expect(adapter.byId("emoji-1")).toMatchObject({
      id: "emoji-1",
      name: "shipit",
      src: "https://cdn.test/emoji/shipit.png",
      srcset: undefined,
      animated: false,
      deletedAt: null,
    });
    expect(adapter.byName("party-parrot")?.animated).toBe(true);
    expect(adapter.byId("emoji-3")).toBeUndefined();
  });

  it("follows the messages it reads", () => {
    let messages = $state<{ customEmoji: CallChatCustomEmoji[] }[]>([]);
    const adapter = new GuestCustomEmojiAdapter(() => messages);

    expect(adapter.byId("emoji-2")).toBeUndefined();

    messages = [{ customEmoji: [PARROT] }];

    expect(adapter.byId("emoji-2")?.name).toBe("party-parrot");
  });

  it("marks a removed emoji so it renders muted", () => {
    const adapter = new GuestCustomEmojiAdapter(() => [
      { customEmoji: [{ ...SHIPIT, deleted: true }] },
    ]);

    expect(adapter.byId("emoji-1")?.deletedAt).not.toBeNull();
    expect(adapter.byName("shipit")?.deletedAt).not.toBeNull();
  });

  it("resolves a name to the live emoji over a removed one", () => {
    const removed = { ...SHIPIT, id: "emoji-old", deleted: true };
    const later = new GuestCustomEmojiAdapter(() => [{ customEmoji: [SHIPIT, removed] }]);
    const earlier = new GuestCustomEmojiAdapter(() => [{ customEmoji: [removed, SHIPIT] }]);

    expect(later.byName("shipit")?.id).toBe("emoji-1");
    expect(earlier.byName("shipit")?.id).toBe("emoji-1");
  });

  it("offers nothing to pick and links nowhere", () => {
    const adapter = new GuestCustomEmojiAdapter(() => [{ customEmoji: [SHIPIT] }]);

    expect(adapter.loading).toBe(false);
    expect(adapter.all).toEqual([]);
    expect(adapter.offered).toEqual([]);
    expect(adapter.manageHref()).toBeUndefined();
    expect(adapter.sourceOf()).toMatchObject({ kind: "workspace" });
  });
});

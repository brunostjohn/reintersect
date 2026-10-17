/// <reference types="jest" />

// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import type { ChatFollowUp } from "@/components/chat/model/followUps";
import type { ChatMessageRow } from "@/components/chat/model/types";
import type { NativeMenuItem } from "@/components/native/types";
import type { FollowUpMenuSource } from "./chatExtraItems";
import { m } from "@reintersect/copy/messages";
import { reactionEmojiName } from "./agentReactionItems";
import { chatExtraMenuItems, followUpMenuItems } from "./chatExtraItems";

jest.mock("@reintersect/effect/schema", () =>
  jest.requireActual("../model/jestMocks").effectSchemaMock(),
);
jest.mock("@reintersect/tiptap/isomorphic", () =>
  jest.requireActual("../model/jestMocks").tiptapIsomorphicMock(),
);

interface RowOptions {
  readonly own?: boolean;
  readonly agentEmojis?: ReadonlyArray<string>;
}

const messageRow = ({ own = false, agentEmojis = [] }: RowOptions = {}) =>
  ({
    kind: "message",
    messageId: "message-1",
    author: { isViewer: own },
    reactions: [
      { emoji: "👍", actors: [{ memberId: "member-kai" }] },
      ...agentEmojis.map((emoji) => ({ emoji, actors: [{ actorId: "reintersect" }] })),
    ],
  }) as unknown as ChatMessageRow;

const PENDING: ChatFollowUp = { id: "fu-1", messageId: "message-1", kind: "noReplyBy", dueAt: 1 };

interface FollowUpOptions {
  readonly allowed?: boolean;
  readonly pending?: ChatFollowUp;
}

const followUps = ({ allowed = true, pending }: FollowUpOptions = {}): FollowUpMenuSource => ({
  allows: () => allowed,
  forMessage: () => pending,
  kindFor: ({ author }) => (author.isViewer ? "noReplyBy" : "remindMe"),
  cancel: jest.fn(),
});

const flat = (items: ReadonlyArray<NativeMenuItem>): ReadonlyArray<string> =>
  items.flatMap((item) =>
    item.inline === true && item.submenu !== undefined
      ? ["|", ...flat(item.submenu)]
      : [item.label],
  );

const CORRECTION: NativeMenuItem = { label: "Move to…", onPress: jest.fn() };

const menu = (overrides: Partial<Parameters<typeof chatExtraMenuItems>[0]> = {}) =>
  chatExtraMenuItems({
    row: messageRow(),
    writable: true,
    corrections: () => [CORRECTION],
    followUps: followUps(),
    onRemind: jest.fn(),
    removeAgent: undefined,
    emojiName: (emoji) => emoji,
    ...overrides,
  });

describe("followUpMenuItems", () => {
  it("offers a reply reminder on your own message and a plain one on anyone else's", () => {
    const onRemind = jest.fn();
    const [own] = followUpMenuItems({
      row: messageRow({ own: true }),
      followUps: followUps(),
      onRemind,
    });
    const [other] = followUpMenuItems({ row: messageRow(), followUps: followUps(), onRemind });

    expect(own?.label).toBe(m.dm_extras_follow_up_no_reply());
    expect(own?.icon).toBe("alarm-clock");
    expect(other?.label).toBe(m.dm_extras_follow_up_remind());

    own?.onPress?.();
    expect(onRemind).toHaveBeenCalledWith(m.dm_extras_follow_up_no_reply());
  });

  it("turns into Cancel reminder once one is set, and cancels that reminder", () => {
    const source = followUps({ pending: PENDING });
    const [item] = followUpMenuItems({ row: messageRow(), followUps: source, onRemind: jest.fn() });

    expect(item?.label).toBe(m.dm_extras_follow_up_cancel());
    expect(item?.icon).toBe("alarm-clock-off");

    item?.onPress?.();
    expect(source.cancel).toHaveBeenCalledWith(PENDING);
  });

  it("offers nothing where reminders are not allowed", () => {
    expect(
      followUpMenuItems({
        row: messageRow(),
        followUps: followUps({ allowed: false, pending: PENDING }),
        onRemind: jest.fn(),
      }),
    ).toStrictEqual([]);
  });
});

describe("chatExtraMenuItems", () => {
  it("puts corrections first, then reminders and Reintersect's reactions, each in its own group", () => {
    const items = menu({
      row: messageRow({ agentEmojis: ["🎉"] }),
      removeAgent: jest.fn(),
    });

    expect(flat(items)).toStrictEqual([
      "|",
      "Move to…",
      "|",
      m.dm_extras_follow_up_remind(),
      m.dm_extras_agent_reaction_remove({ emoji: "🎉" }),
    ]);
  });

  it("drops corrections and agent reactions when the chat is read-only, keeping reminders", () => {
    const items = menu({
      row: messageRow({ agentEmojis: ["🎉"] }),
      writable: false,
      removeAgent: jest.fn(),
    });

    expect(flat(items)).toStrictEqual(["|", m.dm_extras_follow_up_remind()]);
  });

  it("leaves out empty groups so no stray separators show", () => {
    expect(menu({ corrections: () => [], followUps: followUps({ allowed: false }) })).toStrictEqual(
      [],
    );
    expect(flat(menu({ followUps: followUps({ allowed: false }) }))).toStrictEqual([
      "|",
      "Move to…",
    ]);
  });

  it("removes only Reintersect's reactions, through the surface", () => {
    const removeAgent = jest.fn();
    const row = messageRow({ agentEmojis: ["🎉", "custom:emoji-1"] });
    const items = menu({
      row,
      corrections: () => [],
      followUps: followUps({ allowed: false }),
      removeAgent,
      emojiName: (emoji) => reactionEmojiName(emoji, [{ id: "emoji-1", name: "party" }]),
    });

    expect(flat(items)).toStrictEqual([
      "|",
      m.dm_extras_agent_reaction_remove({ emoji: "🎉" }),
      m.dm_extras_agent_reaction_remove({ emoji: ":party:" }),
    ]);

    const [group] = items;
    group?.submenu?.[1]?.onPress?.();
    expect(removeAgent).toHaveBeenCalledWith({ message: row, emoji: "custom:emoji-1" });
  });

  it("offers no agent reaction removal on a surface that can't remove them", () => {
    expect(
      flat(menu({ row: messageRow({ agentEmojis: ["🎉"] }), corrections: () => [] })),
    ).toStrictEqual(["|", m.dm_extras_follow_up_remind()]);
  });
});

describe("reactionEmojiName", () => {
  it("names a custom emoji by its shortcode and keeps a plain one as it is", () => {
    expect(reactionEmojiName("🎉", [])).toBe("🎉");
    expect(reactionEmojiName("custom:emoji-1", [{ id: "emoji-1", name: "party" }])).toBe(":party:");
    expect(reactionEmojiName("custom:emoji-9", [])).toBe(
      m.composer_reaction_unavailable_custom_emoji(),
    );
  });
});

/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import type { ChatMessageRow } from "@/components/chat/model/types";
import type { NativeMenuItem } from "@/components/native/types";
import type { ChatMessageMenuInput } from "./chatMessageMenuItems";
import { m } from "@reintersect/copy/messages";
import { chatMessageMenuItems, menuAccessibilityActions } from "./chatMessageMenuItems";

interface RowOptions {
  readonly filed?: boolean;
  readonly plainText?: string;
  readonly reacted?: boolean;
}

interface Access {
  readonly canWrite: boolean;
  readonly canEdit: boolean;
  readonly canDelete: boolean;
}

const REACTION_GROUP = {
  emoji: "👀",
  actors: [{ id: "reaction-1", memberId: "member-2", anchorKeys: [], hasWholeReaction: true }],
};

const messageRow = ({
  filed = true,
  plainText = "Ship it on Friday",
  reacted = false,
}: RowOptions = {}) =>
  ({
    kind: "message",
    messageId: "message-1",
    plainText,
    conversation: filed ? { conversationId: "post-1" } : null,
    reactions: reacted ? [REACTION_GROUP] : [],
  }) as unknown as ChatMessageRow;

const OWN_WRITABLE: Access = { canWrite: true, canEdit: true, canDelete: true };
const OTHER_MEMBER: Access = { canWrite: true, canEdit: false, canDelete: false };
const OTHER_AS_ADMIN: Access = { canWrite: true, canEdit: false, canDelete: true };
const READ_ONLY: Access = { canWrite: false, canEdit: false, canDelete: false };

const menu = (access: Access, overrides: Partial<ChatMessageMenuInput> = {}) =>
  chatMessageMenuItems({
    row: messageRow(),
    ...access,
    extraItems: [],
    onReply: jest.fn(),
    onOpenConversation: jest.fn(),
    onCopyText: jest.fn(),
    onCopyLink: jest.fn(),
    onEdit: jest.fn(),
    onDelete: jest.fn(),
    ...overrides,
  });

const flat = (items: ReadonlyArray<NativeMenuItem>): ReadonlyArray<string> =>
  items.flatMap((item) =>
    item.inline === true && item.submenu !== undefined
      ? ["|", ...flat(item.submenu)]
      : [item.label],
  );

const REPLY = m.common_actions_reply();
const OPEN = m.circle_chat_stream_action_open_conversation();
const COPY_TEXT = m.circles_copy_text();
const COPY_LINK = m.common_actions_copy_link();
const EDIT = m.common_actions_edit();
const DELETE = m.common_actions_delete();
const REACTIONS = m.mobile_chat_message_reactions();

describe("chatMessageMenuItems", () => {
  it("lists an own filed circle message in the web order", () => {
    expect(flat(menu(OWN_WRITABLE))).toEqual([
      "|",
      REPLY,
      OPEN,
      COPY_TEXT,
      COPY_LINK,
      "|",
      EDIT,
      DELETE,
    ]);
  });

  it("drops edit and delete on someone else's message", () => {
    expect(flat(menu(OTHER_MEMBER))).toEqual(["|", REPLY, OPEN, COPY_TEXT, COPY_LINK]);
  });

  it("keeps delete for an owner or admin on someone else's message", () => {
    expect(flat(menu(OTHER_AS_ADMIN))).toEqual([
      "|",
      REPLY,
      OPEN,
      COPY_TEXT,
      COPY_LINK,
      "|",
      DELETE,
    ]);
  });

  it("offers only reading actions when the circle isn't writable", () => {
    expect(flat(menu(READ_ONLY))).toEqual(["|", OPEN, COPY_TEXT, COPY_LINK]);
  });

  it("hides open conversation for an unfiled message", () => {
    expect(flat(menu(OTHER_MEMBER, { row: messageRow({ filed: false }) }))).not.toContain(OPEN);
  });

  it("hides open conversation when the screen gives no handler", () => {
    const items = menu(OTHER_MEMBER, { onOpenConversation: undefined });

    expect(flat(items)).not.toContain(OPEN);
  });

  it("lists a DM message without a conversation, editable by its author", () => {
    expect(flat(menu(OWN_WRITABLE, { row: messageRow({ filed: false }) }))).toEqual([
      "|",
      REPLY,
      COPY_TEXT,
      COPY_LINK,
      "|",
      EDIT,
      DELETE,
    ]);
  });

  it("hides copy text when the message has no text", () => {
    expect(flat(menu(OTHER_MEMBER, { row: messageRow({ plainText: "  " }) }))).not.toContain(
      COPY_TEXT,
    );
  });

  it("puts show in chat after reply and add reaction first when they're given", () => {
    const items = menu(OTHER_MEMBER, {
      onAddReaction: jest.fn(),
      onShowInChat: jest.fn(),
    });

    expect(flat(items).slice(0, 4)).toEqual([
      "|",
      m.common_actions_add_reaction(),
      REPLY,
      m.circle_chat_stream_action_show_in_chat(),
    ]);
  });

  it("lists who reacted after reply once the message has reactions", () => {
    const items = menu(OTHER_MEMBER, {
      row: messageRow({ reacted: true }),
      onAddReaction: jest.fn(),
      onShowReactions: jest.fn(),
    });

    expect(flat(items).slice(0, 5)).toEqual([
      "|",
      m.common_actions_add_reaction(),
      REPLY,
      REACTIONS,
      OPEN,
    ]);
  });

  it("hides who reacted on a message without reactions", () => {
    const items = menu(OTHER_MEMBER, { onShowReactions: jest.fn() });

    expect(flat(items)).not.toContain(REACTIONS);
  });

  it("opens who reacted from its item and offers it to VoiceOver", () => {
    const onShowReactions = jest.fn();
    const items = menu(READ_ONLY, { row: messageRow({ reacted: true }), onShowReactions });
    const action = menuAccessibilityActions(items).find(({ label }) => label === REACTIONS);

    action?.run();

    expect(onShowReactions).toHaveBeenCalledTimes(1);
  });

  it("places the surface's extra items between the actions and the edit group", () => {
    const extraItems: ReadonlyArray<NativeMenuItem> = [
      { inline: true, label: "", submenu: [{ label: "Remind me", onPress: jest.fn() }] },
    ];

    expect(flat(menu(OWN_WRITABLE, { extraItems }))).toEqual([
      "|",
      REPLY,
      OPEN,
      COPY_TEXT,
      COPY_LINK,
      "|",
      "Remind me",
      "|",
      EDIT,
      DELETE,
    ]);
  });

  it("marks delete destructive", () => {
    const deleteItem = menu(OWN_WRITABLE)
      .flatMap((item) => item.submenu ?? [item])
      .find(({ label }) => label === DELETE);

    expect(deleteItem?.destructive).toBe(true);
  });

  it("calls the row's handlers from its items", () => {
    const onReply = jest.fn();
    const onDelete = jest.fn();
    const items = menu(OWN_WRITABLE, { onReply, onDelete }).flatMap(
      (item) => item.submenu ?? [item],
    );

    items.find(({ label }) => label === REPLY)?.onPress?.();
    items.find(({ label }) => label === DELETE)?.onPress?.();

    expect(onReply).toHaveBeenCalledTimes(1);
    expect(onDelete).toHaveBeenCalledTimes(1);
  });
});

describe("menuAccessibilityActions", () => {
  it("flattens groups and skips submenus and disabled items", () => {
    const remind = jest.fn();
    const items: ReadonlyArray<NativeMenuItem> = [
      { inline: true, label: "", submenu: [{ label: REPLY, onPress: jest.fn() }] },
      { label: "Remind me", submenu: [{ label: "Tomorrow", onPress: remind }] },
      { label: "Unfile", disabled: true, onPress: jest.fn() },
      { inline: true, label: "", submenu: [{ label: DELETE, onPress: jest.fn() }] },
    ];

    expect(menuAccessibilityActions(items).map(({ label }) => label)).toEqual([REPLY, DELETE]);
  });

  it("gives every action a unique name", () => {
    const names = menuAccessibilityActions(menu(OWN_WRITABLE)).map(({ name }) => name);

    expect(new Set(names).size).toBe(names.length);
  });
});

/// <reference types="jest" />

// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import type { StatusChip } from "@/components/chat/model/types";
import type { ConversationMenuCard } from "./correctionMenuItems";
import { m } from "@reintersect/copy/messages";
import {
  canMergeConversation,
  conversationCorrectionItems,
  messageCorrectionItems,
  statusNativeIcon,
} from "./correctionMenuItems";

const PRICING = { postId: "post-pricing", title: "Team price" };

const messageItems = (target: Parameters<typeof messageCorrectionItems>[0]["target"]) => {
  const handlers = {
    onStart: jest.fn(),
    onMoveTo: jest.fn(),
    onUnfile: jest.fn(),
    onSplit: jest.fn(),
  };

  return { handlers, items: messageCorrectionItems({ target, ...handlers }) };
};

const card = (kind: ConversationMenuCard["kind"]): ConversationMenuCard => ({
  postId: PRICING.postId,
  title: PRICING.title,
  kind,
  status: { phase: "waiting", circleStatusId: null, icon: null } as StatusChip,
});

const conversationItems = (menuCard: ConversationMenuCard, writable = true) => {
  const handlers = { onRename: jest.fn(), onMerge: jest.fn(), onSetStatus: jest.fn() };

  return {
    handlers,
    items: conversationCorrectionItems({ card: menuCard, writable, ...handlers }),
  };
};

describe("messageCorrectionItems", () => {
  it("offers Start a conversation then Move to… for an unfiled message", () => {
    const { handlers, items } = messageItems({ kind: "unfiled" });

    expect(items.map(({ label }) => label)).toStrictEqual([
      m.circle_chat_machine_start(),
      m.circle_chat_machine_move_to(),
    ]);
    expect(items.map(({ icon }) => icon)).toStrictEqual([
      "message-square-plus",
      "arrow-right-left",
    ]);

    items[1]?.onPress?.();
    expect(handlers.onMoveTo).toHaveBeenCalledWith(null);
    items[0]?.onPress?.();
    expect(handlers.onStart).toHaveBeenCalled();
  });

  it("offers Move to…, Unfile and Split from here for a filed message, in the web's order", () => {
    const { handlers, items } = messageItems({ kind: "filed", conversation: PRICING });

    expect(items.map(({ label }) => label)).toStrictEqual([
      m.circle_chat_machine_move_to(),
      m.circle_chat_machine_unfile(),
      m.circle_chat_machine_split(),
    ]);

    items[0]?.onPress?.();
    items[1]?.onPress?.();
    items[2]?.onPress?.();
    expect(handlers.onMoveTo).toHaveBeenCalledWith(PRICING);
    expect(handlers.onUnfile).toHaveBeenCalledWith(PRICING);
    expect(handlers.onSplit).toHaveBeenCalledWith(PRICING);
  });
});

describe("conversationCorrectionItems", () => {
  it("offers Rename, Merge into… and Set status on a writable conversation", () => {
    const { handlers, items } = conversationItems(card("message"));

    expect(items.map(({ label }) => label)).toStrictEqual([
      m.common_actions_rename(),
      m.circle_chat_machine_merge_into(),
      m.circle_chat_machine_set_status(),
    ]);

    items[2]?.onPress?.();
    expect(handlers.onSetStatus).toHaveBeenCalled();
  });

  it("never merges a decision or a call", () => {
    for (const kind of ["decision", "call"] as const) {
      expect(conversationItems(card(kind)).items.map(({ label }) => label)).toStrictEqual([
        m.common_actions_rename(),
        m.circle_chat_machine_set_status(),
      ]);
      expect(canMergeConversation({ kind })).toBe(false);
    }
  });

  it("offers nothing where the circle can't be written to", () => {
    expect(conversationItems(card("message"), false).items).toStrictEqual([]);
  });
});

describe("statusNativeIcon", () => {
  it("uses the status's own icon when the app ships it, else the phase glyph", () => {
    expect(statusNativeIcon({ phase: "doing", icon: "flag" })).toBe("flag");
    expect(statusNativeIcon({ phase: "done", icon: "not-a-shipped-icon" })).toBe("circle-check");
    expect(statusNativeIcon({ phase: "discussing", icon: null })).toBe("message-circle");
  });
});

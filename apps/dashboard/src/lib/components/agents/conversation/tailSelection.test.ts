import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import { describe, expect, it, vi } from "vitest";
import { selectNewestMessages } from "./tailSelection";

const message = (id: string, role: AgentUIMessage["role"]): AgentUIMessage => ({
  id,
  role,
  parts: [{ type: "text", text: id }],
});
const user = message("u1", "user");
const assistant = message("a1", "assistant");
const newerUser = message("u2", "user");
const newerAssistant = message("a2", "assistant");

const histories = [[], [user], [assistant], [user, assistant, newerUser, newerAssistant]];
const tails = [
  [],
  [newerAssistant],
  [newerUser, newerAssistant],
  [assistant, newerUser],
  [message("a1", "assistant"), message("a1", "user"), newerAssistant],
  [message("a2", "assistant"), message("u1", "user")],
];

describe("newest conversation selection", () => {
  it("preserves the previous merged-order result for empty, pending, duplicate, and overridden IDs", () => {
    for (const uiMessages of histories) {
      for (const tail of tails) {
        const chatRendered = new Map(tail.map((value) => [value.id, value]));
        const merged = [
          ...uiMessages.filter((value) => !chatRendered.has(value.id)),
          ...chatRendered.values(),
        ];
        const selected = selectNewestMessages({ uiMessages, chatRendered });

        expect(selected.lastUserMessageId).toBe(
          merged.findLast((value) => value.role === "user")?.id,
        );
        expect(selected.lastAssistantMessageId).toBe(
          merged.findLast((value) => value.role === "assistant")?.id,
        );
        expect(selected.lastRenderedMessage).toBe(merged.at(-1));
      }
    }
  });

  it("does not inspect persisted message IDs when both latest roles are already in the live tail", () => {
    const readId = vi.fn((id: string) => id);
    const uiMessages = Array.from({ length: 30 }, (_, index) => ({
      get id() {
        return readId(`persisted-${index}`);
      },
      role: "assistant" as const,
      parts: [],
    }));
    const chatRendered = new Map([
      [newerUser.id, newerUser],
      [newerAssistant.id, newerAssistant],
    ]);

    expect(selectNewestMessages({ uiMessages, chatRendered })).toEqual({
      lastUserMessageId: newerUser.id,
      lastAssistantMessageId: newerAssistant.id,
      lastRenderedMessage: newerAssistant,
    });
    expect(readId).not.toHaveBeenCalled();
  });
});

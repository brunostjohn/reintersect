import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Effect, Layer } from "effect";
import { vi } from "vitest";
import { CHARS_PER_TOKEN } from "./estimate";
import {
  budgetRetainedUserMessages,
  loadRetainedUserMessages,
  RETAINED_USER_MESSAGES_TOKEN_BUDGET,
} from "./retainedUserMessages";

const CONVERSATION_ID = "conversation-1";
const CHECKPOINT_SORT_PATH = "01J000000000000000000000ZZ";

const textDoc = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

const userEvent = (id: string, text: string) => ({
  id,
  sortPath: id,
  userMessageId: `${id}-message`,
  userMessage: {
    id: `${id}-message`,
    content: textDoc(text),
    author: { user: { firstName: "Ada", lastName: "Lovelace" } },
    attachments: [],
  },
});

const makeLayer = (events: readonly unknown[]) => {
  const queries = vi.fn();

  const layer = Layer.succeed(PrismaService, {
    memberAgentConversationEvent: {
      findMany: (args: unknown) => {
        queries(args);

        return Effect.succeed(events);
      },
    },
  } as never);

  return { layer, queries };
};

describe("budgetRetainedUserMessages", () => {
  it("keeps every message oldest first when they fit the budget", () => {
    expect(budgetRetainedUserMessages(["oldest", "middle", "newest"], 100)).toStrictEqual([
      "oldest",
      "middle",
      "newest",
    ]);
  });

  it("drops the oldest messages once the budget is spent", () => {
    const exact = "a".repeat(10 * CHARS_PER_TOKEN);

    expect(budgetRetainedUserMessages([exact, "b".repeat(10 * CHARS_PER_TOKEN)], 10)).toStrictEqual(
      ["b".repeat(10 * CHARS_PER_TOKEN)],
    );
  });

  it("truncates the first message that does not fit and stops there", () => {
    const oldest = "a".repeat(10 * CHARS_PER_TOKEN);
    const newest = "b".repeat(5 * CHARS_PER_TOKEN);

    expect(budgetRetainedUserMessages(["ancient", oldest, newest], 10)).toStrictEqual([
      `${"a".repeat(5 * CHARS_PER_TOKEN)}\n[truncated]`,
      newest,
    ]);
  });

  it("keeps nothing when the budget is zero", () => {
    expect(budgetRetainedUserMessages(["anything"], 0)).toStrictEqual([]);
  });
});

describe("loadRetainedUserMessages", () => {
  it.effect("renders the user messages before the checkpoint oldest first", () => {
    const { layer, queries } = makeLayer([
      userEvent("event-1", "Sort my inbox"),
      userEvent("event-2", "Then draft a reply"),
    ]);

    return Effect.gen(function* () {
      const retained = yield* loadRetainedUserMessages({
        conversationId: CONVERSATION_ID,
        beforeSortPath: CHECKPOINT_SORT_PATH,
        attributeSenders: false,
      });

      expect(retained).toStrictEqual(["Sort my inbox", "Then draft a reply"]);
      expect(queries).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            conversationId: CONVERSATION_ID,
            userMessageId: { not: null },
            sortPath: { lt: CHECKPOINT_SORT_PATH },
          },
          orderBy: [{ sortPath: "asc" }, { id: "asc" }],
        }),
      );
    }).pipe(Effect.provide(layer));
  });

  it.effect("attributes senders when the conversation has several participants", () => {
    const { layer } = makeLayer([userEvent("event-1", "Sort my inbox")]);

    return Effect.gen(function* () {
      const retained = yield* loadRetainedUserMessages({
        conversationId: CONVERSATION_ID,
        beforeSortPath: CHECKPOINT_SORT_PATH,
        attributeSenders: true,
      });

      expect(retained[0]).toContain("sender: Ada Lovelace");
      expect(retained[0]).toContain("Sort my inbox");
    }).pipe(Effect.provide(layer));
  });

  it.effect("drops messages that render to nothing", () => {
    const { layer } = makeLayer([
      {
        id: "event-1",
        sortPath: "event-1",
        userMessageId: "event-1-message",
        userMessage: {
          id: "event-1-message",
          content: { type: "doc", content: [] },
          author: { user: { firstName: "Ada", lastName: "Lovelace" } },
          attachments: [],
        },
      },
      userEvent("event-2", "Sort my inbox"),
    ]);

    return Effect.gen(function* () {
      const retained = yield* loadRetainedUserMessages({
        conversationId: CONVERSATION_ID,
        beforeSortPath: CHECKPOINT_SORT_PATH,
        attributeSenders: false,
      });

      expect(retained).toStrictEqual(["Sort my inbox"]);
    }).pipe(Effect.provide(layer));
  });

  it.effect("applies the retained token budget newest first", () => {
    const oversized = "a".repeat(RETAINED_USER_MESSAGES_TOKEN_BUDGET * CHARS_PER_TOKEN);
    const { layer } = makeLayer([
      userEvent("event-1", oversized),
      userEvent("event-2", "Sort my inbox"),
    ]);

    return Effect.gen(function* () {
      const retained = yield* loadRetainedUserMessages({
        conversationId: CONVERSATION_ID,
        beforeSortPath: CHECKPOINT_SORT_PATH,
        attributeSenders: false,
      });

      expect(retained).toHaveLength(2);
      expect(retained[0]?.endsWith("\n[truncated]")).toBe(true);
      expect(retained[0]?.length).toBeLessThan(oversized.length);
      expect(retained[1]).toBe("Sort my inbox");
    }).pipe(Effect.provide(layer));
  });
});

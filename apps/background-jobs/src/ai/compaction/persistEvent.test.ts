import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { ULID_LENGTH } from "@reintersect/database/ulid";
import { Effect, Layer, Option } from "effect";
import { vi } from "vitest";
import { abandonCompactionEvent, beginCompactionEvent } from "./persistEvent";

const CONVERSATION_ID = "conversation-1";
const PLACEHOLDER_SORT_PATH = "01J000000000000000000000ZZ";
const PARENT_SORT_PATH = "01J000000000000000000000AA";

interface EventRow {
  readonly sortPath: string;
}

const makeLayer = (options: {
  placeholder?: EventRow | null;
  parent?: EventRow | null;
  last?: EventRow | null;
}) => {
  const createdEvents: { sortPath: string; systemEventId: string }[] = [];
  const createdSystemEvents: { kind: string; data: unknown }[] = [];
  const counts = vi.fn();
  const lookups: Record<string, unknown>[] = [];

  const layer = Layer.succeed(PrismaService, {
    $transaction: (effect: Effect.Effect<unknown>) => effect,
    memberAgentConversation: {
      update: (args: { data: unknown }) => {
        counts(args.data);

        return Effect.succeed({ id: CONVERSATION_ID });
      },
      updateMany: (args: { data: unknown }) => {
        counts(args.data);

        return Effect.succeed({ count: 1 });
      },
    },
    memberAgentConversationSystemEvent: {
      create: (args: { data: { kind: string; data: unknown } }) => {
        createdSystemEvents.push(args.data);

        return Effect.succeed({ id: "system-1", ...args.data });
      },
      deleteMany: () => Effect.succeed({ count: 1 }),
    },
    memberAgentConversationEvent: {
      findFirst: (args: { where: Record<string, unknown> }) => {
        lookups.push(args.where);

        if ("assistantMessageId" in args.where) {
          return Effect.succeed(options.placeholder ?? null);
        }
        if ("sortPath" in args.where) return Effect.succeed(options.parent ?? null);

        return Effect.succeed(options.last ?? null);
      },
      create: (args: { data: { sortPath: string; systemEventId: string } }) => {
        createdEvents.push(args.data);

        return Effect.succeed(args.data);
      },
      deleteMany: () => Effect.succeed({ count: 1 }),
    },
  } as never);

  return { layer, createdEvents, createdSystemEvents, counts, lookups };
};

describe("beginCompactionEvent", () => {
  it.effect("slots the checkpoint between the last history event and the placeholder", () => {
    const { layer, createdEvents, createdSystemEvents } = makeLayer({
      placeholder: { sortPath: PLACEHOLDER_SORT_PATH },
      parent: { sortPath: PARENT_SORT_PATH },
    });

    return Effect.gen(function* () {
      const begun = yield* beginCompactionEvent({
        conversationId: CONVERSATION_ID,
        assistantMessageId: "assistant-1",
      });

      expect(Option.isSome(begun)).toBe(true);
      expect(createdSystemEvents[0]).toMatchObject({
        kind: "compaction",
        data: { status: "pending" },
      });

      const sortPath = createdEvents[0]?.sortPath ?? "";
      expect(Option.getOrThrow(begun).sortPath).toBe(sortPath);
      expect(sortPath.startsWith(PARENT_SORT_PATH)).toBe(true);
      expect(sortPath.length).toBe(ULID_LENGTH * 2);
      expect(sortPath > PARENT_SORT_PATH).toBe(true);
      expect(sortPath < PLACEHOLDER_SORT_PATH).toBe(true);
    }).pipe(Effect.provide(layer));
  });

  it.effect("positions the checkpoint among top-level events only", () => {
    const placed = makeLayer({
      placeholder: { sortPath: PLACEHOLDER_SORT_PATH },
      parent: { sortPath: PARENT_SORT_PATH },
    });
    const appended = makeLayer({ last: { sortPath: PARENT_SORT_PATH } });

    return Effect.gen(function* () {
      yield* beginCompactionEvent({
        conversationId: CONVERSATION_ID,
        assistantMessageId: "assistant-1",
      }).pipe(Effect.provide(placed.layer));
      yield* beginCompactionEvent({ conversationId: CONVERSATION_ID }).pipe(
        Effect.provide(appended.layer),
      );

      expect(placed.lookups[1]).toStrictEqual({
        conversationId: CONVERSATION_ID,
        parentId: null,
        sortPath: { lt: PLACEHOLDER_SORT_PATH },
      });
      expect(appended.lookups).toStrictEqual([{ conversationId: CONVERSATION_ID, parentId: null }]);
    });
  });

  it.effect("appends at the end when the run has no placeholder event", () => {
    const { layer, createdEvents } = makeLayer({ last: { sortPath: PARENT_SORT_PATH } });

    return Effect.gen(function* () {
      const begun = yield* beginCompactionEvent({ conversationId: CONVERSATION_ID });

      expect(Option.isSome(begun)).toBe(true);

      const sortPath = createdEvents[0]?.sortPath ?? "";
      expect(sortPath.length).toBe(ULID_LENGTH);
      expect(sortPath > PARENT_SORT_PATH).toBe(true);
    }).pipe(Effect.provide(layer));
  });

  it.effect("creates nothing when no event precedes the placeholder", () => {
    const { layer, createdEvents, createdSystemEvents } = makeLayer({
      placeholder: { sortPath: PLACEHOLDER_SORT_PATH },
      parent: null,
    });

    return Effect.gen(function* () {
      const begun = yield* beginCompactionEvent({
        conversationId: CONVERSATION_ID,
        assistantMessageId: "assistant-1",
      });

      expect(Option.isNone(begun)).toBe(true);
      expect(createdEvents).toHaveLength(0);
      expect(createdSystemEvents).toHaveLength(0);
    }).pipe(Effect.provide(layer));
  });
});

describe("abandonCompactionEvent", () => {
  it.effect("removes the event pair and restores the event count", () => {
    const { layer, counts } = makeLayer({});

    return Effect.gen(function* () {
      yield* abandonCompactionEvent({
        conversationId: CONVERSATION_ID,
        systemEventId: "system-1",
      });

      expect(counts).toHaveBeenCalledWith({ eventCount: { decrement: 1 } });
    }).pipe(Effect.provide(layer));
  });
});

import { describe, expect, it } from "@effect/vitest";
import { COMPACTION_SYSTEM_EVENT_KIND, PrismaService } from "@reintersect/database";
import { BRUNO_MEMBER_ID } from "@reintersect/database/seedIds";
import { Effect, Option, Ref } from "effect";
import { beginCompactionEvent } from "#ai/compaction/index";
import { HarnessSessions } from "#services/harnessSessions";
import { compactHarnessConversation } from "./harnessCompaction";
import { appendUserMessage } from "./harnessTestFixtures";
import {
  CONVERSATION_ID,
  FIXTURE_MODELS,
  fixtureTurn,
  loadReplies,
  runTurn,
  seedTurnConversation,
  TURN_USER,
  TurnTestLayer,
} from "./harnessTurnTestSupport";

const beginManualCompaction = beginCompactionEvent({
  conversationId: CONVERSATION_ID,
  actorId: BRUNO_MEMBER_ID,
}).pipe(Effect.map(Option.getOrThrow));

const loadCompactions = Effect.flatMap(PrismaService, (db) =>
  db.memberAgentConversationSystemEvent.findMany({
    where: { conversationId: CONVERSATION_ID, kind: COMPACTION_SYSTEM_EVENT_KIND },
    select: { id: true, data: true },
  }),
);

describe("compactHarnessConversation", () => {
  it.live(
    "compacts a Claude Code conversation with a /compact turn and leaves the cursor alone",
    () =>
      Effect.gen(function* () {
        const sessions = yield* HarnessSessions;
        const prompts: Array<string> = [];

        yield* seedTurnConversation("claudeCode");
        yield* appendUserMessage({ conversationId: CONVERSATION_ID, text: "Hello" });

        const first = yield* runTurn({ kind: "claudeCode", openTurn: fixtureTurn({ prompts }) });
        const { systemEventId } = yield* beginManualCompaction;
        const result = yield* compactHarnessConversation({
          conversationId: CONVERSATION_ID,
          systemEventId,
          user: TURN_USER,
          kind: "claudeCode",
          modelId: FIXTURE_MODELS.claudeCode,
          openTurn: fixtureTurn({ prompts }),
        });
        const session = yield* sessions.load(CONVERSATION_ID);

        expect(result).toStrictEqual(Option.some({ outcome: "compacted", tokensBefore: 17_017 }));
        expect(yield* loadCompactions).toStrictEqual([
          {
            id: systemEventId,
            data: expect.objectContaining({
              status: "done",
              summary: expect.stringContaining("<summary>"),
              tokensBefore: 17_017,
            }),
          },
        ]);
        expect(prompts).toStrictEqual([expect.stringContaining("Hello"), "/compact"]);
        expect(Option.map(session, ({ deliveredThrough }) => deliveredThrough)).toStrictEqual(
          Option.map(first.session, ({ deliveredThrough }) => deliveredThrough),
        );
        expect(yield* loadReplies).toHaveLength(1);
      }).pipe(Effect.provide(TurnTestLayer)),
    { timeout: 60_000 },
  );

  it.live(
    "drops a Codex compaction without opening a turn",
    () =>
      Effect.gen(function* () {
        const opened = yield* Ref.make(false);

        yield* seedTurnConversation("codex");

        const { systemEventId } = yield* beginManualCompaction;
        const result = yield* compactHarnessConversation({
          conversationId: CONVERSATION_ID,
          systemEventId,
          user: TURN_USER,
          kind: "codex",
          modelId: FIXTURE_MODELS.codex,
          openTurn: (options) =>
            Ref.set(opened, true).pipe(Effect.zipRight(fixtureTurn()(options))),
        });

        expect(result).toStrictEqual(Option.none());
        expect(yield* Ref.get(opened)).toBe(false);
        expect(yield* loadCompactions).toStrictEqual([]);
      }).pipe(Effect.provide(TurnTestLayer)),
    { timeout: 60_000 },
  );

  it.live(
    "abandons the compaction when the agent has no session to compact yet",
    () =>
      Effect.gen(function* () {
        yield* seedTurnConversation("claudeCode");

        const { systemEventId } = yield* beginManualCompaction;
        const result = yield* compactHarnessConversation({
          conversationId: CONVERSATION_ID,
          systemEventId,
          user: TURN_USER,
          kind: "claudeCode",
          modelId: FIXTURE_MODELS.claudeCode,
          openTurn: fixtureTurn(),
        });

        expect(result).toStrictEqual(
          Option.some({ outcome: "abandoned", reason: "nothing_to_compact" }),
        );
        expect(yield* loadCompactions).toStrictEqual([]);
      }).pipe(Effect.provide(TurnTestLayer)),
    { timeout: 60_000 },
  );
});

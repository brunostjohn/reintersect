import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
} from "@reintersect/database";
import { CIRCLE_AGENT_ACTOR_ID } from "@reintersect/effect/schema";
import { Effect, Exit } from "effect";
import {
  AUSTIN_CTX,
  BRUNO_CTX,
  createAllDbsLayer,
  FABIA_CTX,
  runMutator,
  runTransaction,
  runZQL,
} from "#__test__/index";
import { type DmAgentReactArgsSchema, dmAgentReact } from "#mutations/index";
import { personQueries } from "#queries/people";

type ReactArgs = typeof DmAgentReactArgsSchema.Type;

const AT = Date.UTC(2100, 0, 1, 9);

const TEST_TIMEOUT = { timeout: 30_000 };

const text = (value: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text: value }] }],
});

interface SeedDmOptions {
  readonly toMemberId: string;
  readonly kind?: "message" | "agent";
}

const seedDm = Effect.fn("test.seedDm")(function* ({
  toMemberId,
  kind = "message",
}: SeedDmOptions) {
  const db = yield* PrismaService;

  yield* db.actor.upsert({
    where: { id: CIRCLE_AGENT_ACTOR_ID },
    create: { id: CIRCLE_AGENT_ACTOR_ID, kind: "agent", displayName: "Reintersect" },
    update: {},
  });

  const message = yield* db.memberChatMessage.create({
    data: {
      fromMemberId: BRUNO_MEMBER_ID,
      toMemberId,
      kind,
      content: text("@Reintersect thanks, that settles it"),
      createdAt: new Date(AT),
    },
  });

  return message.id;
});

const reactArgs = (messageId: string, overrides: Partial<ReactArgs> = {}): ReactArgs => ({
  id: createId(),
  messageId,
  partnerMemberId: FABIA_MEMBER_ID,
  emoji: "👍",
  createdAt: AT + 1000,
  ...overrides,
});

const react = (args: ReactArgs) => runMutator(dmAgentReact, { args, ctx: BRUNO_CTX });

const reactResult = (args: ReactArgs) =>
  runTransaction(dmAgentReact.effect({ args, ctx: BRUNO_CTX }));

const messagesFor = (ctx: typeof BRUNO_CTX, personId: string) =>
  runZQL(
    personQueries.messagesPaginated.fn({
      args: { personId, dir: "backward", start: null, limit: 20 },
      ctx,
    }),
  );

describe("[zero.system] dmAgentReact", () => {
  it.effect(
    "puts Reintersect's reaction on the message once, however often the turn is retried",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const messageId = yield* seedDm({ toMemberId: FABIA_MEMBER_ID });
        const args = reactArgs(messageId);

        const first = yield* reactResult(args);
        const replayed = yield* reactResult(args);
        const sameEmoji = yield* reactResult(reactArgs(messageId));
        const another = yield* reactResult(reactArgs(messageId, { emoji: "🎉" }));

        const rows = yield* db.dmAgentReaction.findMany({
          where: { messageId },
          orderBy: { createdAt: "asc" },
          select: { id: true, actorId: true, emoji: true },
        });

        expect([first, replayed, sameEmoji, another]).toStrictEqual([
          { created: true },
          { created: false },
          { created: false },
          { created: true },
        ]);
        expect(rows.map(({ actorId, emoji }) => ({ actorId, emoji }))).toStrictEqual([
          { actorId: CIRCLE_AGENT_ACTOR_ID, emoji: "👍" },
          { actorId: CIRCLE_AGENT_ACTOR_ID, emoji: "🎉" },
        ]);
        expect(rows[0]?.id).toBe(args.id);
        expect(yield* db.memberChatMessageReaction.count({ where: { messageId } })).toBe(0);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
    TEST_TIMEOUT,
  );

  it.effect(
    "shows the reaction to the two people with the message, and to nobody else",
    Effect.fn(
      function* () {
        const messageId = yield* seedDm({ toMemberId: FABIA_MEMBER_ID });

        yield* react(reactArgs(messageId));

        const forBruno = yield* messagesFor(BRUNO_CTX, FABIA_MEMBER_ID);
        const forFabia = yield* messagesFor(FABIA_CTX, BRUNO_MEMBER_ID);
        const forAustin = yield* messagesFor(AUSTIN_CTX, BRUNO_MEMBER_ID);
        const reactionsOf = (rows: typeof forBruno) =>
          rows
            .filter(({ id }) => id === messageId)
            .flatMap(({ agentReactions }) =>
              agentReactions.map(({ actorId, emoji }) => ({ actorId, emoji })),
            );

        expect(reactionsOf(forBruno)).toStrictEqual([
          { actorId: CIRCLE_AGENT_ACTOR_ID, emoji: "👍" },
        ]);
        expect(reactionsOf(forFabia)).toStrictEqual([
          { actorId: CIRCLE_AGENT_ACTOR_ID, emoji: "👍" },
        ]);
        expect(forAustin.filter(({ id }) => id === messageId)).toStrictEqual([]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
    TEST_TIMEOUT,
  );

  it.effect(
    "refuses a message from another conversation and a row that is not a person's message",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const otherPairId = yield* seedDm({ toMemberId: AUSTIN_MEMBER_ID });
        const agentRowId = yield* seedDm({ toMemberId: FABIA_MEMBER_ID, kind: "agent" });

        const otherPair = yield* react(reactArgs(otherPairId)).pipe(Effect.exit);
        const agentRow = yield* react(reactArgs(agentRowId)).pipe(Effect.exit);

        expect(Exit.isFailure(otherPair)).toBe(true);
        expect(Exit.isFailure(agentRow)).toBe(true);
        expect(
          yield* db.dmAgentReaction.count({
            where: { messageId: { in: [otherPairId, agentRowId] } },
          }),
        ).toBe(0);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
    TEST_TIMEOUT,
  );

  it.effect(
    "goes with the message when the message is deleted",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const messageId = yield* seedDm({ toMemberId: FABIA_MEMBER_ID });

        yield* react(reactArgs(messageId));
        yield* db.memberChatMessage.delete({ where: { id: messageId } });

        expect(yield* db.dmAgentReaction.count({ where: { messageId } })).toBe(0);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
    TEST_TIMEOUT,
  );
});

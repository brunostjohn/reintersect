import type { DmAgentContext } from "./context.ts";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { at, createAllDbsLayer, seedConversation } from "@reintersect/zero/test";
import { Array, ConfigProvider, Effect, Exit, Option, Ref } from "effect";
import { AgentRunModelUnavailableError } from "#circleAgent/writeTypes";
import { pairFromMembers } from "#dmExtras/pair";
import { dmPlanServices } from "#testFixtures/dmAgentPlan";
import { carryOutDmPlan } from "./carryOut.ts";
import { dmRunTitle, startDmRun } from "./run.ts";

const TEST_TIMEOUT = { timeout: 60_000 };

const BRUNO = { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID };

const FIXTURE_MODEL_ID = "fixture:echo";

const BRIEF = "Write up the launch notes.\n\nKeep it to one page.";

const SOURCE_MESSAGE_ID = "dm-run-source";

const doc = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

const seedSourceMessage = Effect.flatMap(PrismaService, (db) =>
  db.memberChatMessage.create({
    data: {
      id: SOURCE_MESSAGE_ID,
      content: doc("@Reintersect write up the launch notes"),
      fromMemberId: BRUNO_MEMBER_ID,
      toMemberId: FABIA_MEMBER_ID,
    },
  }),
);

const seedFixtureModel = Effect.gen(function* () {
  const db = yield* PrismaService;

  const conversationId = yield* seedConversation({
    memberId: BRUNO_MEMBER_ID,
    lastMessageAt: at(0),
  });

  yield* db.memberAgentConversation.update({
    where: { id: conversationId },
    data: { modelId: FIXTURE_MODEL_ID, modelProvider: "AnthropicClaudeCode" },
  });
});

const runTestLayer = (generations: Ref.Ref<ReadonlyArray<string>>) =>
  dmPlanServices({
    runGeneration: ({ chatId }) => Ref.update(generations, Array.append(chatId)),
  });

const withFixtureModels = Effect.withConfigProvider(
  ConfigProvider.fromMap(
    new Map([
      ["AGENT_FIXTURE_MODELS", "true"],
      ["IN_PLAYWRIGHT", "true"],
    ]),
  ).pipe(ConfigProvider.orElse(() => ConfigProvider.fromEnv())),
);

const turnFor = () => ({
  id: "dm-run-turn",
  agentMessageId: createId(),
  runConversationId: createId(),
  sourceMessageId: SOURCE_MESSAGE_ID,
});

const CONTEXT = {
  pair: pairFromMembers(BRUNO_MEMBER_ID, FABIA_MEMBER_ID, REINTERSECT_ORG_ID),
  mentioner: { memberId: BRUNO_MEMBER_ID, userId: BRUNO_USER_ID, name: "Bruno", timeZone: null },
  partner: { memberId: FABIA_MEMBER_ID, userId: "unused", name: "Fabia", timeZone: null },
  subject: BRUNO,
  room: { usableEmoji: [], roster: [], askerMemberId: "" },
} as unknown as DmAgentContext;

const TestDbLayer = createAllDbsLayer({ seed: true });

describe("dmRunTitle", () => {
  it("takes the first line of the brief, or a plain title when there is none", () => {
    expect(dmRunTitle(BRIEF)).toBe("Write up the launch notes.");
    expect(dmRunTitle("  \n ")).toBe("Run from a direct message");
    expect(dmRunTitle("a".repeat(200))).toHaveLength(80);
  });
});

describe("startDmRun", () => {
  it.effect(
    "starts one run chat for the two people and schedules its generation once",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const generations = yield* Ref.make<ReadonlyArray<string>>([]);
        const turn = turnFor();
        const start = startDmRun({
          turn,
          member: BRUNO,
          partnerMemberId: FABIA_MEMBER_ID,
          brief: BRIEF,
          agent: "reintersect",
        }).pipe(Effect.provide(runTestLayer(generations)));

        yield* seedSourceMessage;
        yield* seedFixtureModel;
        yield* start;
        yield* start;

        const conversation = yield* db.memberAgentConversation.findUniqueOrThrow({
          where: { id: turn.runConversationId },
          include: {
            sharedWithMembers: true,
            sharedWithCircles: true,
            userMessages: true,
            state: true,
          },
        });

        expect(conversation).toMatchObject({
          memberId: BRUNO_MEMBER_ID,
          purpose: "execute",
          conversationType: "reintersect",
          initiatedFromPostId: null,
          initiatedFromDirectMessageId: SOURCE_MESSAGE_ID,
          title: "Write up the launch notes.",
          modelId: FIXTURE_MODEL_ID,
          state: { hasError: false },
        });
        expect(conversation.sharedWithMembers).toMatchObject([
          { memberId: FABIA_MEMBER_ID, permission: "readWrite" },
        ]);
        expect(conversation.sharedWithCircles).toStrictEqual([]);
        expect(conversation.userMessages).toMatchObject([
          {
            authorId: BRUNO_MEMBER_ID,
            content: {
              type: "doc",
              content: [
                {
                  type: "paragraph",
                  content: [
                    {
                      type: "text",
                      text: "Requested by mentioning Reintersect in a direct message.",
                    },
                  ],
                },
                {
                  type: "paragraph",
                  content: [{ type: "text", text: "Write up the launch notes." }],
                },
                { type: "paragraph", content: [{ type: "text", text: "Keep it to one page." }] },
              ],
            },
          },
        ]);
        expect(yield* Ref.get(generations)).toStrictEqual([turn.runConversationId]);
      }).pipe(withFixtureModels, Effect.provide(TestDbLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "fails with model unavailable and starts nothing when the asker has no model",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const generations = yield* Ref.make<ReadonlyArray<string>>([]);
        const turn = turnFor();

        yield* seedSourceMessage;
        yield* db.memberAgentConversation.updateMany({
          where: { memberId: BRUNO_MEMBER_ID },
          data: { modelId: null, modelProvider: null },
        });

        const result = yield* startDmRun({
          turn,
          member: BRUNO,
          partnerMemberId: FABIA_MEMBER_ID,
          brief: BRIEF,
          agent: "reintersect",
        }).pipe(Effect.provide(runTestLayer(generations)), Effect.exit);

        expect(result).toStrictEqual(
          Exit.fail(
            new AgentRunModelUnavailableError({ memberId: BRUNO_MEMBER_ID, reason: "no_model" }),
          ),
        );
        expect(
          yield* db.memberAgentConversation.findUnique({ where: { id: turn.runConversationId } }),
        ).toBeNull();
        expect(yield* Ref.get(generations)).toStrictEqual([]);
      }).pipe(withFixtureModels, Effect.provide(TestDbLayer)),
    TEST_TIMEOUT,
  );
});

describe("carryOutDmPlan for a run", () => {
  const RUN_PLAN = {
    kind: "run",
    acknowledgement: "Writing up the launch notes.",
    brief: BRIEF,
    agent: "reintersect",
    handoff: false,
  } as const;

  it.effect(
    "starts the run and answers with a line and the run card",
    () =>
      Effect.gen(function* () {
        const generations = yield* Ref.make<ReadonlyArray<string>>([]);
        const turn = turnFor();

        yield* seedSourceMessage;
        yield* seedFixtureModel;

        const answer = yield* carryOutDmPlan({
          plan: RUN_PLAN,
          turn,
          context: CONTEXT,
          actions: [],
        }).pipe(Effect.provide(runTestLayer(generations)));
        const handoff = yield* carryOutDmPlan({
          plan: { ...RUN_PLAN, acknowledgement: "", handoff: true },
          turn,
          context: CONTEXT,
          actions: [],
        }).pipe(Effect.provide(runTestLayer(generations)));

        expect(answer.outcome).toBe("run");
        expect(Option.getOrNull(answer.content)).toMatchObject({
          type: "doc",
          content: [
            { type: "paragraph" },
            { type: "agentBlock", attrs: { kind: "run", id: turn.runConversationId } },
          ],
        });
        expect(JSON.stringify(Option.getOrNull(answer.content))).toContain(
          "Writing up the launch notes.",
        );
        expect(handoff.outcome).toBe("handoff");
        expect(JSON.stringify(Option.getOrNull(handoff.content))).toContain(
          "This needs more than a quick answer, so I've started a run.",
        );
        expect(yield* Ref.get(generations)).toStrictEqual([turn.runConversationId]);
      }).pipe(withFixtureModels, Effect.provide(TestDbLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "tells the asker to connect a model when they have none, and starts nothing",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const generations = yield* Ref.make<ReadonlyArray<string>>([]);
        const turn = turnFor();

        yield* seedSourceMessage;
        yield* db.memberAgentConversation.updateMany({
          where: { memberId: BRUNO_MEMBER_ID },
          data: { modelId: null, modelProvider: null },
        });

        const answer = yield* carryOutDmPlan({
          plan: RUN_PLAN,
          turn,
          context: CONTEXT,
          actions: [],
        }).pipe(Effect.provide(runTestLayer(generations)));

        expect(answer.outcome).toBe("no_model");
        expect(JSON.stringify(Option.getOrNull(answer.content))).toContain(
          "connects a model in Settings",
        );
        expect(JSON.stringify(Option.getOrNull(answer.content))).not.toContain("agentBlock");
        expect(yield* Ref.get(generations)).toStrictEqual([]);
      }).pipe(withFixtureModels, Effect.provide(TestDbLayer)),
    TEST_TIMEOUT,
  );
});

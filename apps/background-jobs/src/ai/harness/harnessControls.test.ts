import type {
  HarnessV1PromptControl,
  HarnessV1PromptTurnOptions,
  HarnessV1StreamPart,
} from "@ai-sdk/harness";
import type { HarnessKind } from "@reintersect/effect/ai/harness";
import type { MultiChoiceOutput } from "@reintersect/effect/schema";
import type { ClientToolResult } from "#ai/clientTools/index";
import type { AgentUIMessage } from "#exports/ai/index";
import type { AdaptSession, AgentUIMessageChunk } from "./harnessTurnTestSupport";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { jsonSchema, tool } from "ai";
import { Array, Effect, Option, pipe } from "effect";
import { clientTools } from "#ai/clientTools/index";
import { fixtureUsage } from "./fixtureHarnessSteps";
import { EXECUTE_DECLARATION_PROMPT } from "./harnessExecute";
import { appendUserMessage } from "./harnessTestFixtures";
import { CONTINUE_PROMPT, harnessTurnLead } from "./harnessTurnInput";
import {
  CONVERSATION_ID,
  cursorsForSteps,
  fixtureTurn,
  promptText,
  recordStreamChunks,
  runTurn,
  seedTurnConversation,
  stepCursors,
  TurnTestLayer,
  textOf,
} from "./harnessTurnTestSupport";

const KINDS: ReadonlyArray<HarnessKind> = ["claudeCode", "codex"];

const QUESTION_TOOLS = { multiChoice: clientTools.multiChoice };

const ANSWER: typeof MultiChoiceOutput.Type = {
  answers: [
    { question: "Which environment should I target?", selected: "reply", reply: "Staging" },
    {
      question: "Which checks should run first?",
      selected: "replies",
      replies: ["Unit tests", "Type checks"],
    },
  ],
};

const STOP = { unified: "stop", raw: "stop" } as const;

const TASK_COMPLETE_TOOLS = {
  TaskComplete: tool({
    description: "Declare that the task is complete.",
    inputSchema: jsonSchema<{ summary: string }>({
      type: "object",
      properties: { summary: { type: "string" } },
      required: ["summary"],
    }),
  }),
};

type AgentUIMessagePart = AgentUIMessage["parts"][number];

type QuestionCardPart = Extract<AgentUIMessagePart, { type: "tool-multiChoice" }>;

const questionCard = (message: AgentUIMessage) =>
  Array.findFirst(
    message.parts,
    (part): part is QuestionCardPart => part.type === "tool-multiChoice",
  );

const answered = (message: AgentUIMessage, toolCallId: string): AgentUIMessage => ({
  ...message,
  parts: Array.map(
    message.parts,
    (part): AgentUIMessagePart =>
      part.type === "tool-multiChoice" && part.toolCallId === toolCallId
        ? ({ ...part, state: "output-available", output: ANSWER } as AgentUIMessagePart)
        : part,
  ),
});

const countContinues =
  (continues: Array<string>): AdaptSession =>
  (session) => ({
    ...session,
    doContinueTurn: (turn) => {
      continues.push(session.sessionId);

      return session.doContinueTurn(turn);
    },
  });

const declarationParts = (model: string | undefined): ReadonlyArray<HarnessV1StreamPart> => [
  { type: "stream-start", modelId: model },
  {
    type: "tool-call",
    toolCallId: "call_declare_1",
    toolName: "TaskComplete",
    input: JSON.stringify({ summary: "Shipped the fix to staging." }),
    providerExecuted: true,
  },
  {
    type: "tool-result",
    toolCallId: "call_declare_1",
    toolName: "TaskComplete",
    result: { acknowledged: true },
  },
  { type: "finish-step", finishReason: STOP, usage: fixtureUsage(10, 5) },
  { type: "finish", finishReason: STOP, totalUsage: fixtureUsage(10, 5) },
];

const declaringTurn = (turn: HarnessV1PromptTurnOptions): Promise<HarnessV1PromptControl> =>
  Promise.resolve({
    submitToolResult: () => Promise.resolve(),
    done: Promise.resolve().then(() =>
      Array.forEach(declarationParts(turn.model), (part) => turn.emit(part)),
    ),
  });

const declareFirst =
  (prompts: Array<string>): AdaptSession =>
  (session) => ({
    ...session,
    doPromptTurn: (turn) => {
      prompts.push(promptText(turn.prompt));

      return prompts.length === 1 ? declaringTurn(turn) : session.doPromptTurn(turn);
    },
  });

describe("harness questions", () => {
  Array.forEach(KINDS, (kind) =>
    it.live(
      `${kind}: ends the turn with the question card and sends the answer as the next prompt`,
      () =>
        Effect.gen(function* () {
          const prompts: Array<string> = [];
          const continues: Array<string> = [];

          yield* seedTurnConversation(kind);
          yield* appendUserMessage({
            conversationId: CONVERSATION_ID,
            text: "Please ask me where to deploy",
          });

          const asked = yield* runTurn({
            kind,
            tools: QUESTION_TOOLS,
            openTurn: fixtureTurn({ prompts, adapt: countContinues(continues) }),
          });
          const card = questionCard(asked.message);

          expect(card).toMatchObject(
            Option.some({
              state: "input-available",
              input: {
                questions: [
                  { title: "Which environment should I target?" },
                  { title: "Which checks should run first?", multiSelect: true },
                ],
              },
            }),
          );
          expect(asked.end).toStrictEqual(Option.some({ _tag: "completed" }));
          expect(continues).toHaveLength(1);
          expect(
            pipe(
              asked.session,
              Option.flatMapNullable(({ resumeState }) => resumeState),
              Option.map((state) => JSON.stringify(state).includes("continueFrom")),
            ),
          ).toStrictEqual(Option.some(false));

          const { toolCallId } = Option.getOrThrow(card);
          const resolved = answered(asked.message, toolCallId);
          const clientToolResult: ClientToolResult = {
            messageId: asked.message.id,
            toolCallId,
            toolName: "multiChoice",
            output: ANSWER,
          };
          const reply = yield* runTurn({
            kind,
            tools: QUESTION_TOOLS,
            openTurn: fixtureTurn({ prompts }),
            uiMessages: [resolved],
            lead: harnessTurnLead({ clientToolResult, uiMessages: [resolved], continuing: false }),
          });

          expect(prompts).toHaveLength(2);
          expect(prompts[1]).toContain("The member answered the questions you asked.");
          expect(prompts[1]).toContain(
            '"Which environment should I target?" They chose "Staging".',
          );
          expect(reply.message.id).toBe(asked.message.id);
          expect(questionCard(reply.message)).toMatchObject(
            Option.some({ state: "output-available", output: ANSWER }),
          );
          expect(textOf(reply.message)).toContain("They chose");
          expect(reply.end).toStrictEqual(Option.some({ _tag: "completed" }));
          expect(asked.persistedSteps).toBeGreaterThan(0);
          expect(reply.persistedSteps).toBeGreaterThan(asked.persistedSteps);
          expect(reply.completedAt).not.toBeNull();
          expect(reply.completedAt?.getTime()).toBeGreaterThan(asked.completedAt?.getTime() ?? 0);
        }).pipe(Effect.provide(TurnTestLayer)),
      { timeout: 60_000 },
    ),
  );
});

describe("harness execute runs", () => {
  it.live(
    "sends one outcome follow-up to an execute run that declared nothing",
    () =>
      Effect.gen(function* () {
        const prompts: Array<string> = [];
        const chunks: Array<AgentUIMessageChunk> = [];

        yield* seedTurnConversation("claudeCode");
        yield* appendUserMessage({ conversationId: CONVERSATION_ID, text: "Ship the fix" });

        const turn = yield* runTurn({
          kind: "claudeCode",
          purpose: "execute",
          openTurn: fixtureTurn({ prompts }),
        }).pipe(Effect.provide(recordStreamChunks(chunks)));

        expect(prompts).toHaveLength(2);
        expect(prompts[1]).toBe(EXECUTE_DECLARATION_PROMPT);
        expect(turn.nudge).toStrictEqual(Option.some("undeclared"));
        expect(textOf(turn.message)).toContain("Call exactly one of TaskComplete or TaskFailed");
        expect(turn.end).toStrictEqual(Option.some({ _tag: "completed" }));
        expect(stepCursors(chunks)).toStrictEqual(
          cursorsForSteps(turn.message.id, turn.persistedSteps),
        );
      }).pipe(Effect.provide(TurnTestLayer)),
    { timeout: 60_000 },
  );

  it.live(
    "sends no follow-up when the execute run declared its outcome",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const prompts: Array<string> = [];

        yield* seedTurnConversation("claudeCode");
        yield* appendUserMessage({ conversationId: CONVERSATION_ID, text: "Ship the fix" });

        const turn = yield* runTurn({
          kind: "claudeCode",
          purpose: "execute",
          tools: TASK_COMPLETE_TOOLS,
          openTurn: fixtureTurn({ adapt: declareFirst(prompts) }),
        });

        expect(prompts).toHaveLength(1);
        expect(turn.nudge).toStrictEqual(Option.none());
        expect(
          yield* db.memberAgentConversationAssistantSegment.findMany({
            where: { assistantMessageId: turn.message.id, kind: "outcome" },
            select: { part: true },
          }),
        ).toMatchObject([
          {
            part: { type: "tool-TaskComplete", input: { summary: "Shipped the fix to staging." } },
          },
        ]);
      }).pipe(Effect.provide(TurnTestLayer)),
    { timeout: 60_000 },
  );

  it.live(
    "sends no follow-up to a chat turn",
    () =>
      Effect.gen(function* () {
        const prompts: Array<string> = [];

        yield* seedTurnConversation("claudeCode");
        yield* appendUserMessage({ conversationId: CONVERSATION_ID, text: "Hello" });

        const turn = yield* runTurn({ kind: "claudeCode", openTurn: fixtureTurn({ prompts }) });

        expect(prompts).toHaveLength(1);
        expect(turn.nudge).toStrictEqual(Option.none());
      }).pipe(Effect.provide(TurnTestLayer)),
    { timeout: 60_000 },
  );
});

describe("harness continue", () => {
  it.live(
    "sends the continue prompt when Try again brings nothing new",
    () =>
      Effect.gen(function* () {
        const prompts: Array<string> = [];

        yield* seedTurnConversation("claudeCode");
        yield* appendUserMessage({ conversationId: CONVERSATION_ID, text: "Hello" });
        yield* runTurn({ kind: "claudeCode", openTurn: fixtureTurn({ prompts }) });

        const retried = yield* runTurn({
          kind: "claudeCode",
          openTurn: fixtureTurn({ prompts }),
          lead: harnessTurnLead({ uiMessages: [], continuing: true }),
        });

        expect(prompts).toHaveLength(2);
        expect(prompts[1]).toBe(CONTINUE_PROMPT);
        expect(textOf(retried.message)).toContain(CONTINUE_PROMPT);
        expect(retried.end).toStrictEqual(Option.some({ _tag: "completed" }));
      }).pipe(Effect.provide(TurnTestLayer)),
    { timeout: 60_000 },
  );
});

import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_TEAM_ID,
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_TEAM_ID,
  FABIA_MEMBER_ID,
  FABIA_TEAM_ID,
  FRENS_TEAM_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Cause, Effect, Exit, Layer, Option } from "effect";
import { loadAgentPromptContext } from "#ai/preparePrompts";
import {
  DirectRunUnconfirmedError,
  directRunPrompt,
  directRunPromptContext,
  resolveDirectRun,
} from "./runScope.ts";

const TEST_TIMEOUT = { timeout: 60_000 };

const RUN_CONVERSATION_ID = "dm-run-conversation";

const SOURCE_MESSAGE_ID = "dm-run-source";

const seedTurn = Effect.flatMap(PrismaService, (db) =>
  db.dmAgentTurn.create({
    data: {
      sourceKey: `dm-agent:${SOURCE_MESSAGE_ID}`,
      organizationId: REINTERSECT_ORG_ID,
      sourceMessageId: SOURCE_MESSAGE_ID,
      fromMemberId: BRUNO_MEMBER_ID,
      toMemberId: FABIA_MEMBER_ID,
      agentMessageId: "dm-run-answer",
      runConversationId: RUN_CONVERSATION_ID,
      status: "completed",
      attempts: 1,
    },
  }),
);

const resolve = (
  memberId: string,
  overrides: Partial<Parameters<typeof resolveDirectRun>[0]> = {},
) =>
  resolveDirectRun({
    conversationId: RUN_CONVERSATION_ID,
    directMessageId: SOURCE_MESSAGE_ID,
    conversationType: "reintersect",
    member: { memberId, orgId: REINTERSECT_ORG_ID },
    ...overrides,
  });

const refusal = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  Effect.map(Effect.exit(effect), (exit) =>
    Exit.isFailure(exit)
      ? Option.map(Cause.dieOption(exit.cause), (defect) =>
          defect instanceof DirectRunUnconfirmedError
            ? `${defect.reason}:${defect.conversationId}`
            : "another defect",
        )
      : Option.none<string>(),
  );

const untouchedDatabase = Layer.succeed(PrismaService, {} as never);

const seededDatabase = () => createAllDbsLayer({ seed: true });

describe("resolveDirectRun", () => {
  it.effect("leaves every chat that did not start from a direct message alone, with no query", () =>
    Effect.gen(function* () {
      const scope = yield* resolve(BRUNO_MEMBER_ID, { directMessageId: null });
      const harness = yield* resolve(BRUNO_MEMBER_ID, {
        directMessageId: null,
        conversationType: "claudeCode",
      });

      expect(scope).toStrictEqual(Option.none());
      expect(harness).toStrictEqual(Option.none());
    }).pipe(Effect.provide(untouchedDatabase)),
  );

  it.effect(
    "gives either of the two people the pair audience over the circles both are in",
    () =>
      Effect.gen(function* () {
        yield* seedTurn;

        const forBruno = yield* resolve(BRUNO_MEMBER_ID);
        const forFabia = yield* resolve(FABIA_MEMBER_ID);
        const audience = Option.map(forBruno, (scope) => scope.audience);

        expect(Option.isSome(forBruno)).toBe(true);
        expect(forFabia).toStrictEqual(forBruno);
        expect(Option.map(audience, ({ sourceMessageId }) => sourceMessageId)).toStrictEqual(
          Option.some(SOURCE_MESSAGE_ID),
        );
        expect(Option.map(audience, ({ memberIds }) => [...memberIds].sort())).toStrictEqual(
          Option.some([BRUNO_MEMBER_ID, FABIA_MEMBER_ID].sort()),
        );
        expect(
          Option.exists(audience, ({ allowedCircleIds }) =>
            allowedCircleIds.includes(ALL_HANDS_TEAM_ID),
          ),
        ).toBe(true);
        expect(
          Option.exists(audience, ({ allowedCircleIds }) =>
            [BRUNO_TEAM_ID, FABIA_TEAM_ID, FRENS_TEAM_ID].some((id) =>
              allowedCircleIds.includes(id),
            ),
          ),
        ).toBe(false);
      }).pipe(Effect.provide(seededDatabase())),
    TEST_TIMEOUT,
  );

  it.effect(
    "refuses to run for anyone outside the two, for an unknown origin and for another agent",
    () =>
      Effect.gen(function* () {
        yield* seedTurn;

        const outsider = yield* refusal(resolve(AUSTIN_MEMBER_ID));
        const unknown = yield* refusal(
          resolve(BRUNO_MEMBER_ID, { conversationId: "another-conversation" }),
        );
        const harness = yield* refusal(resolve(BRUNO_MEMBER_ID, { conversationType: "codex" }));

        expect(outsider).toStrictEqual(Option.some(`not_a_participant:${RUN_CONVERSATION_ID}`));
        expect(unknown).toStrictEqual(Option.some("turn_missing:another-conversation"));
        expect(harness).toStrictEqual(Option.some(`agent_not_allowed:${RUN_CONVERSATION_ID}`));
      }).pipe(Effect.provide(seededDatabase())),
    TEST_TIMEOUT,
  );
});

describe("directRunPrompt", () => {
  const PROMPT = { codingEnabled: true, compiledPrompt: "You are Reintersect.", promptRef: "ref" };

  it("returns the prompt untouched for a chat that did not start from a direct message", () => {
    expect(directRunPrompt(Option.none(), PROMPT)).toBe(PROMPT);
  });

  const DIRECT = Option.some({ audience: { allowedCircleIds: [] } } as never);

  it("keeps coding on and says what the run can reach and do when it did", () => {
    const direct = directRunPrompt(DIRECT, PROMPT);

    expect(direct.codingEnabled).toBe(true);
    expect(direct.promptRef).toBe("ref");
    expect(direct.compiledPrompt).toContain("You are Reintersect.\n\n## This run");
    expect(direct.compiledPrompt).toContain(
      "You can open repositories, run code, build previews and open pull requests here.",
    );
    expect(direct.compiledPrompt).toContain("personal environment variables are unavailable");
    expect(direct.compiledPrompt).toContain("You cannot change what is remembered in this run");
    expect(direct.compiledPrompt).not.toContain("You cannot open a repository");
  });

  it("says the run cannot code when coding is off for the member", () => {
    const direct = directRunPrompt(DIRECT, { ...PROMPT, codingEnabled: false });

    expect(direct.codingEnabled).toBe(false);
    expect(direct.compiledPrompt).toContain(
      "You cannot open a repository, run code or change what is remembered in this run.",
    );
  });
});

describe("directRunPromptContext", () => {
  it.effect(
    "keeps the loaded context for an ordinary chat and names only shared circles for a run from a direct message",
    () =>
      Effect.gen(function* () {
        yield* seedTurn;

        const loaded = yield* loadAgentPromptContext({
          chatId: RUN_CONVERSATION_ID,
          memberId: BRUNO_MEMBER_ID,
        });
        const directRun = yield* resolve(BRUNO_MEMBER_ID);
        const ordinary = yield* directRunPromptContext({
          directRun: Option.none(),
          loaded,
          chatId: RUN_CONVERSATION_ID,
          memberId: BRUNO_MEMBER_ID,
        });
        const direct = yield* directRunPromptContext({
          directRun,
          loaded,
          chatId: RUN_CONVERSATION_ID,
          memberId: BRUNO_MEMBER_ID,
        });

        expect(ordinary).toBe(loaded);
        expect(loaded.promptVariables.circlesAndIds).toContain(BRUNO_TEAM_ID);
        expect(loaded.promptVariables.circlesAndIds).toContain(FRENS_TEAM_ID);
        expect(direct.promptVariables.circlesAndIds).toContain(ALL_HANDS_TEAM_ID);
        expect(direct.promptVariables.circlesAndIds).not.toContain(BRUNO_TEAM_ID);
        expect(direct.promptVariables.circlesAndIds).not.toContain(FRENS_TEAM_ID);
        expect(direct.userData).toStrictEqual(loaded.userData);
      }).pipe(Effect.provide(seededDatabase())),
    TEST_TIMEOUT,
  );
});

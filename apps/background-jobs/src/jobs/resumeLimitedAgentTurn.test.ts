import type { ResumeGenerationOptions } from "#services/generationScheduling";
import { describe, expect, it } from "@effect/vitest";
import { ModelProvider, PrismaService } from "@reintersect/database";
import { MutexLockAlreadyHeldError } from "@reintersect/effect/errors";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { Effect, Layer, Option } from "effect";
import { GenerationScheduler } from "#services/generationScheduling";
import { ResumeLimitedAgentTurn } from "./resumeLimitedAgentTurn";

const CONVERSATION_ID = "conversation-limited";
const MEMBER_ID = "member-1";
const ORG_ID = "org-1";
const USER_ID = "user-1";
const REPLY_ID = "reply-limited";

const PAYLOAD = {
  conversationId: CONVERSATION_ID,
  memberId: MEMBER_ID,
  assistantMessageId: REPLY_ID,
  failedStreamId: "stream-failed",
};

interface ResumeFixtureOptions {
  readonly latestReplyId?: string | null;
  readonly ongoingStreamId?: string | null;
  readonly lockHeld?: boolean;
  readonly writable?: boolean;
  readonly cardPhase?: "failed" | "recovered";
}

const limitCard = (phase: "failed" | "recovered") => ({
  part: {
    type: "data-agentError",
    id: "agent-error",
    data: { kind: "provider-usage-limit", phase, resetsAt: 7200, retryable: false },
  },
});

const resumeFixture = ({
  latestReplyId = REPLY_ID,
  ongoingStreamId = null,
  lockHeld = false,
  writable = true,
  cardPhase = "failed",
}: ResumeFixtureOptions = {}) => {
  const calls: Array<string> = [];
  const resumed: Array<ResumeGenerationOptions> = [];
  const requested: Array<Record<string, unknown>> = [];
  const lookups: Array<Record<string, unknown>> = [];

  const layer = Layer.mergeAll(
    Layer.succeed(PrismaService, {
      $queryRaw: () => Effect.succeed([{ created: 0 }]),
      memberAgentConversation: {
        findFirst: (request: Record<string, unknown>) =>
          Effect.sync(() => {
            lookups.push(request);

            return writable
              ? {
                  conversationType: "claudeCode",
                  modelProvider: ModelProvider.AnthropicClaudeCode,
                  modelId: "claude-opus-5-5",
                  reasoningEffort: null,
                  state: { ongoingStreamId, generationRequestedAt: null },
                }
              : null;
          }),
      },
      memberAgentConversationState: {
        updateMany: (request: { readonly data: Record<string, unknown> }) =>
          Effect.sync(() => {
            if (!("generationRequestedById" in request.data)) return { count: 1 };

            requested.push(request);
            calls.push("request");

            return { count: 1 };
          }),
      },
      memberAgentConversationEvent: {
        findFirst: () =>
          Effect.succeed(latestReplyId === null ? null : { assistantMessageId: latestReplyId }),
      },
      memberAgentConversationAssistantSegment: {
        findMany: () => Effect.succeed([limitCard(cardPhase)]),
      },
      member: {
        findUnique: () =>
          Effect.succeed({ deactivated: false, organizationId: ORG_ID, userId: USER_ID }),
      },
    } as never),
    Layer.succeed(RedisClientService, {
      get: () => Effect.succeed(null),
      synchronizedMutex: (id: string) => ({
        unsafeLock: lockHeld
          ? Effect.fail(new MutexLockAlreadyHeldError({ id, message: "held" }))
          : Effect.sync(() => calls.push("lock")),
        passLock: () => Effect.sync(() => calls.push("passLock")),
        unlock: Effect.sync(() => calls.push("unlock")),
      }),
    } as never),
    Layer.succeed(GenerationScheduler, {
      scheduleGeneration: () => Effect.void,
      resumeGeneration: (options: ResumeGenerationOptions) =>
        Effect.sync(() => {
          resumed.push(options);
          calls.push("resume");
        }),
    }),
  );

  return { calls, resumed, requested, lookups, layer };
};

describe("ResumeLimitedAgentTurn", () => {
  it.effect("continues the limited reply under the conversation lock", () => {
    const fixture = resumeFixture();

    return Effect.gen(function* () {
      yield* ResumeLimitedAgentTurn.run(PAYLOAD, Option.none());

      expect(fixture.calls).toStrictEqual(["lock", "passLock", "request", "resume"]);
      expect(fixture.requested).toMatchObject([
        { data: { generationRequestedById: MEMBER_ID, hasError: false } },
      ]);
      expect(fixture.resumed).toMatchObject([
        {
          chatId: CONVERSATION_ID,
          memberId: MEMBER_ID,
          conversationType: "claudeCode",
          modelProvider: ModelProvider.AnthropicClaudeCode,
          modelId: "claude-opus-5-5",
        },
      ]);
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("leaves the conversation alone when the member already moved past the reply", () => {
    const fixture = resumeFixture({ latestReplyId: "reply-newer" });

    return Effect.gen(function* () {
      yield* ResumeLimitedAgentTurn.run(PAYLOAD, Option.none());

      expect(fixture.calls).toStrictEqual([]);
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("leaves a running turn alone", () => {
    const running = resumeFixture({ ongoingStreamId: "stream-running" });

    return Effect.gen(function* () {
      yield* ResumeLimitedAgentTurn.run(PAYLOAD, Option.none()).pipe(Effect.provide(running.layer));

      expect(running.calls).toStrictEqual([]);
    });
  });

  it.effect("fails so the queue retries it while a short job holds the conversation lock", () => {
    const fixture = resumeFixture({ lockHeld: true });

    return Effect.gen(function* () {
      const error = yield* ResumeLimitedAgentTurn.run(PAYLOAD, Option.none()).pipe(Effect.flip);

      expect(error).toMatchObject({
        _tag: "LimitedTurnResumeBusyError",
        conversationId: CONVERSATION_ID,
      });
      expect(fixture.resumed).toStrictEqual([]);
      expect(fixture.calls).toStrictEqual([]);
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("does nothing once a manual Continue already recovered the reply", () => {
    const fixture = resumeFixture({ cardPhase: "recovered" });

    return Effect.gen(function* () {
      yield* ResumeLimitedAgentTurn.run(PAYLOAD, Option.none());

      expect(fixture.calls).toStrictEqual([]);
      expect(fixture.resumed).toStrictEqual([]);
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("stops the resume when the member can no longer write to the conversation", () => {
    const fixture = resumeFixture({ writable: false });

    return Effect.gen(function* () {
      yield* ResumeLimitedAgentTurn.run(PAYLOAD, Option.none());

      expect(fixture.calls).toStrictEqual([]);
      expect(fixture.lookups).toMatchObject([
        {
          where: {
            id: CONVERSATION_ID,
            organizationId: ORG_ID,
            AND: [
              {
                OR: expect.arrayContaining([
                  { memberId: MEMBER_ID },
                  {
                    sharedWithMembers: {
                      some: { memberId: MEMBER_ID, permission: { in: ["readWrite"] } },
                    },
                  },
                ]),
              },
            ],
          },
        },
      ]);
    }).pipe(Effect.provide(fixture.layer));
  });
});

import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { CurrentUser, S3Service } from "@reintersect/effect/services";
import { Effect, Exit, FiberId, Layer, Ref, Scope } from "effect";
import { CodingConversationContext } from "#ai/tools/coding/context";
import { CodingWorkspace } from "#services/codingWorkspace";
import { startCodingTurn } from "./codingTurnLifecycle";

const CONVERSATION_ID = "conversation-1";
const USER = { memberId: "member-1", orgId: "org-1", userId: "user-1" };

interface LifecycleFixtureOptions {
  readonly promotedCommands?: number;
  readonly activeForegroundCommands?: number;
}

interface TaskUpdate {
  readonly data: { readonly continuationState: string };
}

const lifecycleFixture = (options: LifecycleFixtureOptions = {}) => {
  const events: string[] = [];
  const record = (event: string) => Effect.sync(() => events.push(event));
  const workspace = Layer.succeed(CodingWorkspace, {
    resetTouchedRepositories: (conversationId: string) => record(`reset:${conversationId}`),
    seedTouchedRepository: (_conversationId: string, repositoryId: string) =>
      record(`seed:${repositoryId}`),
    clearTouchedRepositories: (conversationId: string) => record(`clear:${conversationId}`),
    salvage: () =>
      Effect.gen(function* () {
        const user = yield* CurrentUser;
        const context = yield* CodingConversationContext;

        yield* record(`salvage:${user.memberId}:${context.conversationId}`);
      }),
  } as unknown as CodingWorkspace);
  const prisma = Layer.succeed(PrismaService, {
    memberAgentConversationTask: {
      updateMany: ({ data }: TaskUpdate) =>
        record(`tasks:${data.continuationState}`).pipe(
          Effect.as({ count: options.promotedCommands ?? 0 }),
        ),
    },
    memberAgentConversationCodingCommand: {
      count: () => Effect.succeed(options.activeForegroundCommands ?? 0),
    },
  } as never);
  const storage = Layer.succeed(S3Service, {} as never);

  return { events, layer: Layer.mergeAll(workspace, prisma, storage) };
};

const runTurn = (exit: Exit.Exit<unknown, unknown>) =>
  Effect.gen(function* () {
    const scope = yield* Scope.make();
    const attributionMemberId = yield* Ref.make<string | undefined>(USER.memberId);

    yield* startCodingTurn({
      conversationId: CONVERSATION_ID,
      repositoryIds: ["repo-1", "repo-2"],
      user: USER,
      codingContext: { conversationId: CONVERSATION_ID, attributionMemberId },
    }).pipe(Scope.extend(scope));

    yield* Scope.close(scope, exit);
  });

describe("startCodingTurn", () => {
  it.effect("seeds every opened repository and clears them after a finished turn", () => {
    const { events, layer } = lifecycleFixture();

    return Effect.gen(function* () {
      yield* runTurn(Exit.void);

      expect(events).toEqual([
        `reset:${CONVERSATION_ID}`,
        "seed:repo-1",
        "seed:repo-2",
        "tasks:AwaitingCompletion",
        `clear:${CONVERSATION_ID}`,
      ]);
    }).pipe(Effect.provide(layer));
  });

  it.effect("parks task continuations instead of salvaging when the turn is stopped", () => {
    const { events, layer } = lifecycleFixture();

    return Effect.gen(function* () {
      yield* runTurn(Exit.interrupt(FiberId.none));

      expect(events.slice(3)).toEqual(["tasks:Disabled", `clear:${CONVERSATION_ID}`]);
    }).pipe(Effect.provide(layer));
  });

  it.effect(
    "salvages unfinished work as the member when a failed turn left nothing running",
    () => {
      const { events, layer } = lifecycleFixture();

      return Effect.gen(function* () {
        yield* runTurn(Exit.fail("provider failed"));

        expect(events.slice(3)).toEqual([
          "tasks:AwaitingCompletion",
          `salvage:${USER.memberId}:${CONVERSATION_ID}`,
          `clear:${CONVERSATION_ID}`,
        ]);
      }).pipe(Effect.provide(layer));
    },
  );

  it.effect("leaves the work alone while a foreground command is still running", () => {
    const promoted = lifecycleFixture({ promotedCommands: 1 });
    const active = lifecycleFixture({ activeForegroundCommands: 1 });

    return Effect.gen(function* () {
      yield* runTurn(Exit.fail("provider failed")).pipe(Effect.provide(promoted.layer));
      yield* runTurn(Exit.fail("provider failed")).pipe(Effect.provide(active.layer));

      expect(promoted.events.slice(3)).toEqual([
        "tasks:AwaitingCompletion",
        `clear:${CONVERSATION_ID}`,
      ]);
      expect(active.events.slice(3)).toEqual([
        "tasks:AwaitingCompletion",
        `clear:${CONVERSATION_ID}`,
      ]);
    });
  });
});

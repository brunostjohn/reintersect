import type { AgentConversationPurpose } from "@reintersect/effect/schema";
import type { AgentTurnResult } from "@reintersect/effect/services";
import type { TranscriptWriter } from "#ai/transcript/index";
import type { AgentUIMessage } from "#exports/ai/index";
import { describe, expect, it } from "@effect/vitest";
import { ModelProvider, PrismaService } from "@reintersect/database";
import { Effect, Exit, Layer, Logger, LogLevel, Option, Ref, Schema } from "effect";
import { TranscriptSealFailure } from "#ai/transcript/index";
import { AddJobError } from "#exports/errors/index";
import { AgentReferenceScheduler } from "#services/agentReferenceScheduling";
import { CallDoItScheduling } from "#services/callDoItScheduling";
import { finalizeAssistantResponse } from "./finalizeAssistantResponse";

class DatabaseUnavailableError extends Schema.TaggedError<DatabaseUnavailableError>()(
  "DatabaseUnavailableError",
  {},
) {}

const CHAT_ID = "conversation-1";
const STREAM_ID = "stream-1";

const answered = {
  id: "assistant-1",
  role: "assistant",
  parts: [{ type: "text", text: "Done.", state: "done" }],
} as AgentUIMessage;

const declined = {
  id: "assistant-1",
  role: "assistant",
  parts: [
    {
      type: "data-agentError",
      id: "agent-error",
      data: {
        kind: "provider-declined",
        phase: "failed",
        provider: ModelProvider.AnthropicClaudeCode,
        title: "Declined",
        retryable: false,
      },
    },
  ],
} as AgentUIMessage;

const sealFailure = new TranscriptSealFailure({
  messageId: answered.id,
  reason: "PrismaConnectionError",
});

interface FinalizeFixtureOptions {
  readonly sealFails?: boolean;
  readonly bookkeepingFails?: boolean;
  readonly bindingFails?: boolean;
}

const finalizeFixture = (options: FinalizeFixtureOptions = {}) => {
  const events: string[] = [];
  const warnings: unknown[] = [];
  const sealed: AgentUIMessage[] = [];
  const record = (event: string) => Effect.sync(() => events.push(event));
  const writer: TranscriptWriter = {
    step: () => Effect.void,
    seal: (message) =>
      record("seal").pipe(
        Effect.zipRight(Effect.sync(() => sealed.push(message))),
        Effect.zipRight(options.sealFails ? Effect.fail(sealFailure) : Effect.void),
      ),
    reopen: () => Effect.void,
  };
  const stateWrite = ({ where }: { readonly where: Record<string, unknown> }) => {
    if (options.bookkeepingFails) return Effect.fail(new DatabaseUnavailableError());

    return "ongoingStreamId" in where
      ? record("release").pipe(Effect.as({ count: 1 }))
      : Effect.succeed({ count: 1 });
  };
  const prisma = Layer.succeed(PrismaService, {
    $executeRaw: () => Effect.succeed(1),
    $queryRaw: () => Effect.succeed([{ created: 0 }]),
    $transaction: <A, E, R>(effect: Effect.Effect<A, E, R>) =>
      record("transaction").pipe(Effect.zipRight(effect)),
    memberAgentConversationState: { updateMany: stateWrite },
    memberAgentConversation: { update: () => Effect.succeed({ id: CHAT_ID }) },
  } as never);
  const schedulers = Layer.merge(
    Layer.succeed(AgentReferenceScheduler, {
      scheduleBinding: () =>
        options.bindingFails
          ? Effect.fail(new AddJobError({ jobId: "bind", originalError: Option.none() }))
          : record("bind"),
    }),
    Layer.succeed(CallDoItScheduling, { scheduleRelay: () => record("relay") }),
  );
  const logger = Logger.replace(
    Logger.defaultLogger,
    Logger.make(({ logLevel, message }) => {
      if (LogLevel.greaterThanEqual(logLevel, LogLevel.Warning)) warnings.push(message);
    }),
  );

  return { events, warnings, sealed, writer, layer: Layer.mergeAll(prisma, schedulers, logger) };
};

interface FinalizeOptions {
  readonly responseMessage: AgentUIMessage;
  readonly purpose: AgentConversationPurpose;
  readonly writer: TranscriptWriter;
  readonly turnResult: Ref.Ref<AgentTurnResult>;
}

const finalize = ({ responseMessage, purpose, writer, turnResult }: FinalizeOptions) =>
  finalizeAssistantResponse({
    responseMessage,
    chatId: CHAT_ID,
    streamId: STREAM_ID,
    memberId: "member-1",
    purpose,
    turnResult,
    writer,
  });

describe("finalizeAssistantResponse", () => {
  it.effect(
    "seals the reply before the bookkeeping transaction, then queues reference binding",
    () => {
      const { events, sealed, writer, layer } = finalizeFixture();

      return Effect.gen(function* () {
        const turnResult = yield* Ref.make<AgentTurnResult>("declined");

        yield* finalize({ responseMessage: answered, purpose: "chat", writer, turnResult });

        expect(events).toEqual(["seal", "transaction", "release", "bind"]);
        expect(sealed).toEqual([{ ...answered, metadata: { traceId: STREAM_ID } }]);
        expect(yield* Ref.get(turnResult)).toBe("answered");
      }).pipe(Effect.provide(layer));
    },
  );

  it.effect("relays a call Do it only for an execute run", () => {
    const { events, writer, layer } = finalizeFixture();

    return Effect.gen(function* () {
      const turnResult = yield* Ref.make<AgentTurnResult>("answered");

      yield* finalize({ responseMessage: declined, purpose: "execute", writer, turnResult });

      expect(events).toEqual(["seal", "transaction", "release", "bind", "relay"]);
      expect(yield* Ref.get(turnResult)).toBe("declined");
    }).pipe(Effect.provide(layer));
  });

  it.effect("logs a queue it could not reach and still finishes the turn", () => {
    const { events, warnings, writer, layer } = finalizeFixture({ bindingFails: true });

    return Effect.gen(function* () {
      const turnResult = yield* Ref.make<AgentTurnResult>("answered");

      const exit = yield* Effect.exit(
        finalize({ responseMessage: answered, purpose: "execute", writer, turnResult }),
      );

      expect(Exit.isSuccess(exit)).toBe(true);
      expect(events).toEqual(["seal", "transaction", "release", "relay"]);
      expect(warnings).toContainEqual([
        "Could not queue agent reference binding",
        { jobId: "bind" },
      ]);
    }).pipe(Effect.provide(layer));
  });

  it.effect(
    "fails with the seal failure and keeps the stream claimed when the reply is not sealed",
    () => {
      const { events, warnings, writer, layer } = finalizeFixture({ sealFails: true });

      return Effect.gen(function* () {
        const turnResult = yield* Ref.make<AgentTurnResult>("declined");

        const exit = yield* Effect.exit(
          finalize({ responseMessage: answered, purpose: "execute", writer, turnResult }),
        );

        expect(exit).toStrictEqual(Exit.fail(sealFailure));
        expect(events).toEqual(["seal"]);
        expect(warnings).toContainEqual([
          "Failed to persist the agent response message",
          expect.any(TranscriptSealFailure),
        ]);
        expect(yield* Ref.get(turnResult)).toBe("answered");
      }).pipe(Effect.provide(layer));
    },
  );

  it.effect(
    "fails with the bookkeeping error and queues nothing when the transaction fails",
    () => {
      const { events, writer, layer } = finalizeFixture({ bookkeepingFails: true });

      return Effect.gen(function* () {
        const turnResult = yield* Ref.make<AgentTurnResult>("answered");

        const exit = yield* Effect.exit(
          finalize({ responseMessage: answered, purpose: "execute", writer, turnResult }),
        );

        expect(exit).toStrictEqual(Exit.fail(new DatabaseUnavailableError()));
        expect(events).toEqual(["seal", "transaction"]);
      }).pipe(Effect.provide(layer));
    },
  );
});

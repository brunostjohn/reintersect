import { Buffer } from "node:buffer";
import { PrismaService } from "@reintersect/database";
import { RedisClientService } from "@reintersect/effect/services";
import { Clock, Effect, Option, Schema } from "effect";
import { CodingSandboxRuntime } from "#exports/services/codingSandboxRuntime";
import { createJob } from "#lib/jobs/index";

const IDLE_TIMEOUT_MESSAGE = "Stopped after 30 minutes without a new turn.\n";

export const StopCodingSandbox = createJob({
  id: "stop-coding-sandbox",
  payload: Schema.Struct({
    conversationId: Schema.String,
    lifecycleRevision: Schema.Int,
  }),
  run: Effect.fn("jobs.stopCodingSandbox")(function* ({ conversationId, lifecycleRevision }) {
    const db = yield* PrismaService;
    const redis = yield* RedisClientService;
    const runtime = yield* CodingSandboxRuntime;

    const mutex = redis.synchronizedMutex(conversationId);
    const locked = yield* mutex.unsafeLock.pipe(
      Effect.as(true),
      Effect.catchTag("MutexLockAlreadyHeldError", () => Effect.succeed(false)),
    );

    if (!locked) return;

    yield* Effect.addFinalizer(() => Effect.ignore(mutex.unlock));

    const sandbox = yield* db.memberAgentConversationCodingSandbox
      .findFirst({
        where: {
          conversationId,
          lifecycleRevision,
          state: "Running",
        },
      })
      .pipe(Effect.map(Option.fromNullable));

    if (Option.isNone(sandbox)) return;

    const commands = yield* db.memberAgentConversationCodingCommand.findMany({
      where: { sandboxId: sandbox.value.id, state: { in: ["Queued", "Running"] } },
      select: { id: true, vercelCommandId: true },
    });
    yield* db.memberAgentConversationCodingCommand.updateMany({
      where: { id: { in: commands.map(({ id }) => id) }, state: { in: ["Queued", "Running"] } },
      data: { continuationState: "Disabled" },
    });
    yield* Effect.forEach(
      commands,
      ({ id, vercelCommandId }) =>
        runtime
          .stopCommand({
            sandboxName: sandbox.value.vercelSandboxName,
            commandId: vercelCommandId,
          })
          .pipe(
            Effect.catchAll(() =>
              Effect.logWarning("Failed to stop an idle coding command").pipe(
                Effect.annotateLogs({ commandId: id }),
              ),
            ),
          ),
      { concurrency: 4, discard: true },
    );
    const finishedAt = new Date(yield* Clock.currentTimeMillis);

    yield* db.$transaction(
      Effect.forEach(
        commands,
        ({ id }) =>
          Effect.gen(function* () {
            const transitioned = yield* db.memberAgentConversationCodingCommand.updateMany({
              where: { id, state: { in: ["Queued", "Running"] } },
              data: {
                state: "TimedOut",
                finishedAt,
                nextWatchAt: null,
                continuationState: "Disabled",
                outputCursor: { increment: Buffer.byteLength(IDLE_TIMEOUT_MESSAGE) },
              },
            });

            if (transitioned.count === 0) return;

            const command = yield* db.memberAgentConversationCodingCommand.findUniqueOrThrow({
              where: { id },
              select: { outputCursor: true },
            });

            yield* db.memberAgentConversationCodingCommandOutputChunk
              .create({
                data: {
                  commandId: id,
                  cursor: command.outputCursor,
                  stream: "Stderr",
                  content: IDLE_TIMEOUT_MESSAGE,
                },
              })
              .pipe(Effect.asVoid);
            yield* db.memberAgentConversationCodingCommandEnvironment
              .deleteMany({ where: { commandId: id } })
              .pipe(Effect.asVoid);
          }),
        { discard: true },
      ),
    );

    yield* runtime.stopSandbox(sandbox.value.vercelSandboxName);
    yield* db.memberAgentConversationCodingSandbox.updateMany({
      where: { id: sandbox.value.id, lifecycleRevision, state: "Running" },
      data: { state: "Stopped" },
    });
  }, Effect.scoped),
});

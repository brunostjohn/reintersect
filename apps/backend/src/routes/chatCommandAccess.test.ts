import { describe, expect, it } from "@effect/vitest";
import {
  CodingSandboxRuntime,
  type CodingSandboxRuntimeService,
} from "@reintersect/background-jobs";
import { PrismaService } from "@reintersect/database";
import { Effect, Layer } from "effect";
import { CurrentPaid, Paid } from "#middleware/paid/definition";
import {
  codingCommand,
  codingCommandOutput,
  sendCodingCommandInput,
  stopCodingCommand,
} from "#routes/chatCodingCommand";

const paid = new Paid({
  paid: true,
  org: { id: "org-1", name: "Reintersect" },
  member: {
    id: "member-1",
    role: "owner",
    userId: "user-1",
    organizationId: "org-1",
    createdAt: new Date(0),
  },
  session: { userId: "user-1", activeOrganizationId: "org-1" },
  user: { id: "user-1", email: "owner@example.com" },
});

const command = {
  id: "command-1",
  vercelSessionId: "session-1",
  vercelCommandId: "runtime-command-1",
  sandbox: { vercelSandboxName: "sandbox-1" },
  outputChunks: [],
  outputBytes: 12,
  outputLines: 2,
};

const runtimeLayer = (overrides: Partial<CodingSandboxRuntimeService>) =>
  Layer.succeed(CodingSandboxRuntime, {
    stopSandbox: () => Effect.void,
    inspectCommand: () =>
      Effect.succeed({
        state: "Running" as const,
        cursor: 0,
        chunks: [],
        outputTruncated: false,
      }),
    sendCommandInput: () => Effect.void,
    stopCommand: () => Effect.void,
    ...overrides,
  });

describe("chat coding command access", () => {
  it.effect("requires the requested conversation to own the command", () => {
    const lookups: Record<string, unknown>[] = [];
    const layer = Layer.succeed(PrismaService, {
      memberAgentConversationCodingCommand: {
        findFirst: ({ where }: { where: Record<string, unknown> }) => {
          lookups.push(where);
          const sandbox = where.sandbox as {
            conversation: { id: string };
          };

          return Effect.succeed(sandbox.conversation.id === "conversation-1" ? command : null);
        },
      },
    } as unknown as PrismaService);

    return Effect.gen(function* () {
      const found = yield* codingCommand({
        conversationId: "conversation-1",
        commandId: "command-1",
        writable: true,
      });
      const missing = yield* codingCommand({
        conversationId: "conversation-2",
        commandId: "command-1",
        writable: true,
      }).pipe(Effect.flip);

      expect(found.id).toBe("command-1");
      expect(missing._tag).toBe("NotFoundError");
      expect(lookups).toHaveLength(2);
      expect(lookups).toMatchObject([
        {
          OR: [
            { personalEnvironmentIncluded: false },
            {
              sandbox: {
                conversation: {
                  hasMultipleParticipants: false,
                  sharedWithMembers: { none: {} },
                  sharedWithCircles: { none: {} },
                },
              },
            },
          ],
          sandbox: { conversation: { id: "conversation-1" } },
        },
        { sandbox: { conversation: { id: "conversation-2" } } },
      ]);
    }).pipe(Effect.provide(layer), Effect.provideService(CurrentPaid, paid));
  });

  it.effect("sends input through the provider-neutral runtime", () => {
    const inputs: unknown[] = [];
    const db = Layer.succeed(PrismaService, {
      memberAgentConversationCodingCommand: {
        findFirst: () => Effect.succeed(command),
      },
    } as unknown as PrismaService);
    const runtime = runtimeLayer({
      sendCommandInput: (options) =>
        Effect.sync(() => {
          inputs.push(options);
        }),
    });

    return sendCodingCommandInput({
      conversationId: "conversation-1",
      commandId: "command-1",
      input: "yes\n",
    }).pipe(
      Effect.tap(() =>
        Effect.sync(() => {
          expect(inputs).toStrictEqual([
            {
              sandboxName: "sandbox-1",
              runtimeCommandId: "command-1",
              input: "yes\n",
            },
          ]);
        }),
      ),
      Effect.provide(Layer.merge(db, runtime)),
      Effect.provideService(CurrentPaid, paid),
    );
  });

  it.effect("returns only command output after the requested cursor", () => {
    const queries: unknown[] = [];
    const db = Layer.succeed(PrismaService, {
      memberAgentConversationCodingCommand: {
        findFirst: () => Effect.succeed(command),
      },
      memberAgentConversationCodingCommandOutputChunk: {
        findMany: (query: unknown) => {
          queries.push(query);

          return Effect.succeed([
            { cursor: 6, stream: "Stdout", content: "next\n" },
            { cursor: 7, stream: "Stderr", content: "error\n" },
          ]);
        },
      },
    } as unknown as PrismaService);

    return Effect.gen(function* () {
      const page = yield* codingCommandOutput({
        conversationId: "conversation-1",
        commandId: "command-1",
        afterCursor: 5,
      });

      expect(queries).toMatchObject([{ where: { commandId: "command-1", cursor: { gt: 5 } } }]);
      expect(page).toStrictEqual({
        chunks: [
          { cursor: 6, stream: "Stdout", content: "next\n" },
          { cursor: 7, stream: "Stderr", content: "error\n" },
        ],
        cursor: 7,
        hasMore: false,
        totalBytes: 12,
        totalLines: 2,
      });
    }).pipe(Effect.provide(db), Effect.provideService(CurrentPaid, paid));
  });

  it.effect("disables continuation before stopping and persists cancellation", () => {
    const stops: unknown[] = [];
    const updates: unknown[] = [];
    const taskUpdates: unknown[] = [];
    const db = Layer.succeed(PrismaService, {
      $transaction: (effect: Effect.Effect<unknown>) => effect,
      memberAgentConversationCodingPreview: { updateMany: () => Effect.succeed({ count: 0 }) },
      memberAgentConversationCodingCommand: {
        findFirst: () => Effect.succeed(command),
        findUniqueOrThrow: () => Effect.succeed({ firstDiagnostic: null, task: null }),
        updateMany: (request: unknown) => {
          updates.push(request);

          return Effect.succeed({ count: 1 });
        },
      },
      memberAgentConversationTask: {
        updateMany: (request: unknown) => {
          taskUpdates.push(request);

          return Effect.succeed({ count: 1 });
        },
      },
      memberAgentConversationCodingCommandEnvironment: {
        deleteMany: () => Effect.succeed({ count: 0 }),
      },
    } as unknown as PrismaService);
    const runtime = runtimeLayer({
      stopCommand: (options) =>
        Effect.sync(() => {
          stops.push(options);
        }),
    });

    return stopCodingCommand("conversation-1", "command-1").pipe(
      Effect.tap(() =>
        Effect.sync(() => {
          expect(stops).toStrictEqual([
            { sandboxName: "sandbox-1", commandId: "runtime-command-1" },
          ]);
          expect(taskUpdates).toStrictEqual([
            {
              where: {
                commandId: "command-1",
                continuationState: { in: ["AwaitingCompletion", "Pending", "Claimed"] },
              },
              data: { continuationState: "Disabled" },
            },
          ]);
          expect(updates).toHaveLength(1);
          expect(updates[0]).toMatchObject({
            where: { id: "command-1", state: { in: ["Queued", "Running", "Failed"] } },
            data: { state: "Cancelled", nextWatchAt: null },
          });
        }),
      ),
      Effect.provide(Layer.merge(db, runtime)),
      Effect.provideService(CurrentPaid, paid),
    );
  });
});

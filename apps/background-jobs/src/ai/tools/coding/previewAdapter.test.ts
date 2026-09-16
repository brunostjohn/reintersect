import type { Tool } from "@effect/ai";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { effectToolkitToAiSdkToolset } from "@reintersect/effect/ai";
import { AnalyticsService, CurrentUser, S3Service } from "@reintersect/effect/services";
import { asSchema } from "ai";
import { Effect, Layer } from "effect";
import { vi } from "vitest";
import { CodingWorkspace } from "#services/codingWorkspace";
import { CodingConversationContext } from "./context";
import { CodingToolkitLive } from "./handlers";
import { CodingToolkit, type StartPreview } from "./tools";

const fixture = Effect.gen(function* () {
  const runtime = yield* Effect.runtime();
  const startPreview = vi.fn((input: Tool.Parameters<typeof StartPreview>) =>
    Effect.succeed({
      previewId: "preview-fixture",
      commandId: input.commandId,
      port: input.port,
      protocol: input.protocol,
      url: "https://3000-sandbox-team-fixture.previews.reintersect.com",
      status: "waiting_for_server" as const,
    }),
  );
  const dependencies = Layer.mergeAll(
    Layer.succeed(CodingWorkspace, { startPreview } as unknown as CodingWorkspace),
    Layer.succeed(CurrentUser, { memberId: "member", orgId: "workspace", userId: "user" }),
    Layer.succeed(CodingConversationContext, { conversationId: "conversation" }),
    Layer.succeed(PrismaService, {} as PrismaService),
    Layer.succeed(S3Service, {} as S3Service),
    Layer.succeed(AnalyticsService, {} as AnalyticsService),
  );
  const tools = yield* effectToolkitToAiSdkToolset({
    toolkit: CodingToolkit,
    runtime,
    transformToolEffect: (effect) => effect.pipe(Effect.provide(dependencies), Effect.scoped),
  }).pipe(Effect.provide(CodingToolkitLive));

  return { startPreview, tool: tools.StartPreview };
});

describe("StartPreview AI adapter and registered handler", () => {
  it.effect("normalizes absent optional IDs and keeps present ones", () =>
    Effect.gen(function* () {
      const { startPreview, tool } = yield* fixture;
      const schema = asSchema(tool.inputSchema);
      const jsonSchema = yield* Effect.promise(async () => schema.jsonSchema);

      expect(jsonSchema.required).not.toContain("repositoryId");
      expect(jsonSchema.required).not.toContain("commandId");

      const reserved = { port: 3000, protocol: "http" } as const;
      const cases = [
        { input: { port: 3000 }, expected: reserved },
        { input: { port: 3000, repositoryId: null, commandId: " \t\n " }, expected: reserved },
        {
          input: { port: 3000, repositoryId: "", commandId: "command-1" },
          expected: { ...reserved, commandId: "command-1" },
        },
        {
          input: { port: 3000, repositoryId: "repository-1", commandId: "command-1" },
          expected: { ...reserved, repositoryId: "repository-1", commandId: "command-1" },
        },
      ] as const;

      yield* Effect.forEach(cases, ({ input, expected }) =>
        Effect.gen(function* () {
          const decoded = yield* Effect.promise(async () => schema.validate?.(input));

          expect(decoded?.success).toBe(true);
          if (decoded?.success !== true) return yield* Effect.die("Expected valid preview input");

          yield* Effect.promise(async () =>
            tool.execute(decoded.value, { toolCallId: "preview-call", messages: [], context: {} }),
          );

          expect(startPreview).toHaveBeenLastCalledWith(expected);
          expect(Object.keys(startPreview.mock.calls.at(-1)?.[0] ?? {}).sort()).toEqual(
            Object.keys(expected).sort(),
          );
        }),
      );
      expect(startPreview).toHaveBeenCalledTimes(cases.length);
    }),
  );
});

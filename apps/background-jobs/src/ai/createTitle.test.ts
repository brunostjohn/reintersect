import type { ModelDetails } from "@reintersect/effect/schema";
import type { UIMessage } from "ai";
import { describe, expect, it } from "@effect/vitest";
import { ModelProvider, PrismaService } from "@reintersect/database";
import { AiObservabilityTestLayer } from "@reintersect/effect/test";
import { Effect, Layer } from "effect";
import { vi } from "vitest";

const stub = vi.hoisted(() => ({ generated: "" }));

vi.mock("@reintersect/effect/ai", async (importOriginal) => {
  const original = await importOriginal<typeof import("@reintersect/effect/ai")>();
  const { Effect: EffectRuntime } = await import("effect");

  return {
    ...original,
    createCodex: () => EffectRuntime.succeed(() => ({})),
    makePostHogTelemetry: () => EffectRuntime.succeed({}),
    streamText: () => EffectRuntime.succeed({ text: EffectRuntime.sync(() => stub.generated) }),
  };
});

const { createTitle } = await import("./createTitle");

const CHAT_ID = "conversation-1";

const CHEAP_MODEL: ModelDetails = {
  provider: "OpenAICodex",
  id: "gpt-5.6-luna",
  displayName: "GPT-5.6-Luna",
  reasoningEfforts: ["low", "medium"],
};

const UI_MESSAGES: UIMessage[] = [
  {
    id: "user-1",
    role: "user",
    parts: [{ type: "text", text: "Where did the launch plan land?" }],
  },
];

const makeLayer = (storedTitle = "New Chat") => {
  const update = vi.fn(() => Effect.void);
  const findUnique = () => Effect.succeed({ title: storedTitle });

  return {
    update,
    layer: Layer.merge(
      AiObservabilityTestLayer,
      Layer.succeed(PrismaService, { memberAgentConversation: { findUnique, update } } as never),
    ),
  };
};

const runCreateTitle = (transform?: (title: string) => string) =>
  createTitle({
    modelProvider: ModelProvider.OpenAICodex,
    cheapModel: CHEAP_MODEL,
    userId: "user-1",
    chatId: CHAT_ID,
    uiMessages: UI_MESSAGES,
    ...(transform === undefined ? {} : { transform }),
  }) as Effect.Effect<void, unknown, PrismaService>;

describe("createTitle", () => {
  it.effect("stores the generated title unchanged by default", () => {
    const prisma = makeLayer();

    stub.generated = "Launch plan status";

    return Effect.gen(function* () {
      yield* runCreateTitle();

      expect(prisma.update).toHaveBeenCalledExactlyOnceWith({
        where: { id: CHAT_ID },
        data: { title: "Launch plan status" },
      });
    }).pipe(Effect.provide(prisma.layer));
  });

  it.effect("stores the title the transform returns", () => {
    const prisma = makeLayer();

    stub.generated = "Launch plan status";

    return Effect.gen(function* () {
      yield* runCreateTitle((title) => `${title} (moved)`);

      expect(prisma.update).toHaveBeenCalledExactlyOnceWith({
        where: { id: CHAT_ID },
        data: { title: "Launch plan status (moved)" },
      });
    }).pipe(Effect.provide(prisma.layer));
  });

  it.effect("transforms the message fallback when the model title is rejected", () => {
    const prisma = makeLayer();

    stub.generated = "";

    return Effect.gen(function* () {
      yield* runCreateTitle((title) => title.toUpperCase());

      expect(prisma.update).toHaveBeenCalledExactlyOnceWith({
        where: { id: CHAT_ID },
        data: { title: "WHERE DID THE LAUNCH PLAN LAND?" },
      });
    }).pipe(Effect.provide(prisma.layer));
  });

  it.effect("leaves the conversation alone when the stored title already matches", () => {
    const prisma = makeLayer("Launch plan status");

    stub.generated = "Launch plan status";

    return Effect.gen(function* () {
      yield* runCreateTitle();

      expect(prisma.update).not.toHaveBeenCalled();
    }).pipe(Effect.provide(prisma.layer));
  });
});

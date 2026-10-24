import type { DmModelRequest, DmModelResponse } from "#dmExtras/types";
import type { PromiseLine } from "./standalone.ts";
import { OpenRouterClient } from "@effect/ai-openrouter";
import { FetchHttpClient } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { AiObservabilityDisabled } from "@reintersect/effect/services";
import { Array, ConfigProvider, Effect, Layer, Option, Redacted, Ref, Schema } from "effect";
import { DmTaskModel } from "#dmExtras/model";
import { standalonePrompt, unclearPromises, withoutPromises } from "./standalone.ts";
import { linesAnswer } from "./standaloneTestFixtures.ts";
import { answer, entry, redated, withdrawal } from "./testFixtures.ts";

const testLayer = Layer.mergeAll(
  AiObservabilityDisabled,
  OpenRouterClient.layer({ apiKey: Redacted.make("test-key") }).pipe(
    Layer.provide(FetchHttpClient.layer),
  ),
);

const FOUND = answer(
  [
    entry({ key: "N1", text: "Send Ana the signed contract" }),
    entry({ key: "N2", text: "Add the status" }),
  ],
  [withdrawal({ promise: "N2" })],
);

const readingModel = (
  reply: (prompt: string) => unknown,
  prompts: Ref.Ref<ReadonlyArray<string>>,
) =>
  DmTaskModel.of({
    generate: <A, I extends Record<string, unknown>>({ prompt, schema }: DmModelRequest<A, I>) =>
      Ref.update(prompts, Array.append(prompt)).pipe(
        Effect.as<DmModelResponse<A>>({
          value: Schema.decodeUnknownOption(schema)(reply(prompt)),
          costUsd: Option.some(0.001),
        }),
      ),
  });

const read = Effect.fn("test.readPromiseLines")(function* (
  lines: ReadonlyArray<PromiseLine>,
  reply: (prompt: string) => unknown,
) {
  const prompts = yield* Ref.make<ReadonlyArray<string>>([]);

  const unclear = yield* unclearPromises({
    lines,
    source: "dm",
    organizationId: "org_standalone",
    requestKey: "standalone-test",
    privacy: true,
  }).pipe(
    Effect.provideService(DmTaskModel, readingModel(reply, prompts)),
    Effect.withConfigProvider(ConfigProvider.fromMap(new Map())),
  );

  return { unclear, prompts: yield* Ref.get(prompts) };
});

describe("standalonePrompt", () => {
  it("shows each line by its key and nothing from the chat", () => {
    const prompt = standalonePrompt(FOUND.promises);

    expect(prompt).toContain("N1: Send Ana the signed contract");
    expect(prompt).toContain("N2: Add the status");
    expect(prompt).not.toContain(FOUND.promises[0]?.messageId ?? "");
  });
});

describe("withoutPromises", () => {
  it("drops the unclear entries and leaves the rest of the answer as it was", () => {
    const revised = answer([entry({ key: "N1" }), redated()]);

    expect(withoutPromises(revised, ["N1"])).toStrictEqual(answer([redated()]));
    expect(withoutPromises(FOUND, ["N2"]).withdrawals).toStrictEqual(FOUND.withdrawals);
  });
});

describe("unclearPromises", () => {
  it.effect(
    "names the lines a reader can't act on without the chat",
    () =>
      Effect.gen(function* () {
        const { unclear, prompts } = yield* read(FOUND.promises, (prompt) =>
          linesAnswer(prompt, ["N2"]),
        );

        expect(unclear).toStrictEqual(["N2"]);
        expect(prompts).toHaveLength(1);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "keeps every line when the read has no usable answer",
    () =>
      Effect.gen(function* () {
        const { unclear, prompts } = yield* read(FOUND.promises, () => ({ lines: [] }));

        expect(unclear).toStrictEqual([]);
        expect(prompts).toHaveLength(2);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "asks nothing when there is no promise to read",
    () =>
      Effect.gen(function* () {
        const { unclear, prompts } = yield* read([], () => ({ lines: [] }));

        expect(unclear).toStrictEqual([]);
        expect(prompts).toStrictEqual([]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});

import { OpenRouterClient } from "@effect/ai-openrouter";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { AiObservabilityDisabled } from "@reintersect/effect/services";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect, Layer, Option, Ref, Schema } from "effect";
import { STORY_EMBEDDING_DEFAULT_MODEL } from "#stories/config";
import { storyUnitOf } from "#stories/units/draft";
import { StoryUnitEligibility } from "#stories/units/types";
import { upsertStoryUnits } from "#stories/units/upsert";
import { embedUnits } from "./embed.ts";
import { STORY_EMBEDDING_DIMENSIONS } from "./types.ts";

interface EmbeddingsRequest {
  readonly model: string;
  readonly input: unknown;
  readonly dimensions?: number;
}

const vectorFor = (text: string) =>
  Array.makeBy(STORY_EMBEDDING_DIMENSIONS, (index) => (index === 0 ? text.length : 1));

const openRouterRecording = (requests: Ref.Ref<ReadonlyArray<EmbeddingsRequest>>) =>
  Layer.merge(
    Layer.succeed(OpenRouterClient.OpenRouterClient, {
      client: {
        createEmbeddings: (request: EmbeddingsRequest) => {
          const texts = Schema.decodeUnknownSync(Schema.Array(Schema.String))(request.input);

          return Ref.update(requests, Array.append(request)).pipe(
            Effect.as({
              object: "list",
              model: request.model,
              data: Array.map(texts, (text, index) => ({
                object: "embedding",
                embedding: vectorFor(text),
                index,
              })),
              usage: { prompt_tokens: texts.length, total_tokens: texts.length, cost: 0.01 },
            }),
          );
        },
      },
    } as never),
    AiObservabilityDisabled,
  );

interface LoadedUnitOptions {
  readonly sourceKey: string;
  readonly text: string;
  readonly eligibility?: StoryUnitEligibility;
}

const loadedUnit = ({
  sourceKey,
  text,
  eligibility = StoryUnitEligibility.Eligible(),
}: LoadedUnitOptions) =>
  storyUnitOf({
    organizationId: REINTERSECT_ORG_ID,
    kind: "conversation",
    sourceKey,
    sourceId: sourceKey,
    gate: Option.none(),
    eligibility,
    text,
    startedAt: new Date("2026-10-01T09:00:00.000Z"),
    lastActivityAt: new Date("2026-10-02T09:00:00.000Z"),
    participantIds: [],
    entityKeys: [],
    resourceKeys: [],
  });

const unitWhere = (sourceKey: string) => ({
  organizationId_sourceKey: { organizationId: REINTERSECT_ORG_ID, sourceKey },
});

const LOADED = [
  loadedUnit({ sourceKey: "conv:embed-pricing", text: "Pricing launch" }),
  loadedUnit({ sourceKey: "conv:embed-billing", text: "Billing migration" }),
  loadedUnit({
    sourceKey: "conv:embed-merged",
    text: "Merged thread",
    eligibility: StoryUnitEligibility.Ineligible({ reason: "mergedConversation" }),
  }),
  loadedUnit({ sourceKey: "conv:embed-blank", text: "" }),
];

describe("embedUnits", () => {
  it.effect(
    "embeds eligible units whose text changed and skips rows rewritten since they loaded",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const requests = yield* Ref.make<ReadonlyArray<EmbeddingsRequest>>([]);
        const upserted = yield* upsertStoryUnits(Array.map(LOADED, ({ draft }) => draft));

        yield* db.storyUnit.update({
          where: unitWhere("conv:embed-billing"),
          data: { textHash: "rewritten-meanwhile" },
        });

        const result = yield* embedUnits({ units: upserted, texts: LOADED }).pipe(
          Effect.provide(openRouterRecording(requests)),
        );
        const sent = yield* Ref.get(requests);
        const stored = yield* db.storyUnit.findMany({
          where: { organizationId: REINTERSECT_ORG_ID, sourceKey: { startsWith: "conv:embed-" } },
          orderBy: { sourceKey: "asc" },
          select: { sourceKey: true, embedding: true, embeddingModel: true },
        });

        expect(Array.map(upserted, ({ needsEmbedding }) => needsEmbedding)).toStrictEqual([
          true,
          true,
          true,
          true,
        ]);
        expect(sent).toHaveLength(1);
        expect(sent[0]).toMatchObject({
          model: STORY_EMBEDDING_DEFAULT_MODEL,
          dimensions: STORY_EMBEDDING_DIMENSIONS,
          input: ["Pricing launch", "Billing migration"],
        });
        expect(result).toStrictEqual({
          model: STORY_EMBEDDING_DEFAULT_MODEL,
          requested: 2,
          embedded: 1,
          inputTokens: 2,
          costUsd: 0.01,
        });
        expect(stored).toStrictEqual([
          { sourceKey: "conv:embed-billing", embedding: [], embeddingModel: null },
          { sourceKey: "conv:embed-blank", embedding: [], embeddingModel: null },
          { sourceKey: "conv:embed-merged", embedding: [], embeddingModel: null },
          {
            sourceKey: "conv:embed-pricing",
            embedding: vectorFor("Pricing launch"),
            embeddingModel: STORY_EMBEDDING_DEFAULT_MODEL,
          },
        ]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("calls no model when nothing needs an embedding", () =>
    Effect.gen(function* () {
      const requests = yield* Ref.make<ReadonlyArray<EmbeddingsRequest>>([]);

      const result = yield* embedUnits({ units: [], texts: LOADED }).pipe(
        Effect.provide(openRouterRecording(requests)),
      );

      expect(yield* Ref.get(requests)).toStrictEqual([]);
      expect(result).toStrictEqual({
        model: STORY_EMBEDDING_DEFAULT_MODEL,
        requested: 0,
        embedded: 0,
        inputTokens: 0,
        costUsd: 0,
      });
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});

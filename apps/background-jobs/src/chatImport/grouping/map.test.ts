import type { GroupingChannel, GroupingInput, Partition } from "@reintersect/chat-import/grouping";
import { OpenRouterClient } from "@effect/ai-openrouter";
import { describe, expect, it } from "@effect/vitest";
import { DraftMapSchema } from "@reintersect/chat-import/grouping";
import { AiObservabilityDisabled } from "@reintersect/effect/services";
import { Array, Effect, Layer, Option, Schema } from "effect";
import { vi } from "vitest";
import { encodeDraftMap, restoreMap, runMapStage } from "#chatImport/grouping/map";

const IMPORT_ID = "chat-import-grouping-map";

const EMBEDDING_MODEL = "voyageai/voyage-4-lite";

const DIMENSIONS = 512;

const NOW = Date.UTC(2026, 9, 1);

const ENGINEERING = ["eng-backend", "eng-frontend", "eng-infra", "eng-oncall"];

const SALES = ["sales-emea", "sales-americas", "sales-deals", "sales-pipeline"];

const embeddings = vi.hoisted(() => ({
  fail: false,
  calls: [] as Array<{
    readonly model: string;
    readonly texts: ReadonlyArray<string>;
    readonly dimensions?: number;
    readonly observability: { readonly spanName: string };
  }>,
}));

vi.mock("#ai/embeddings", async (importOriginal) => {
  const actual = await importOriginal<typeof import("#ai/embeddings")>();
  const { Effect: EffectRuntime } = await import("effect");

  const vectorFor = (text: string) => {
    if (text.includes("eng")) return [1, 0.1, 0];
    if (text.includes("sales")) return [0.1, 1, 0];

    return [0.2, 0.2, 1];
  };

  return {
    ...actual,
    embedTexts: (options: (typeof embeddings.calls)[number]) =>
      EffectRuntime.suspend(() => {
        embeddings.calls.push(options);

        if (embeddings.fail) {
          return EffectRuntime.fail(new actual.EmbeddingError({ message: "provider down" }));
        }

        return EffectRuntime.succeed({
          vectors: options.texts.map(vectorFor),
          model: options.model,
          inputTokens: 0,
          costUsd: null,
        });
      }),
  };
});

const testLayer = Layer.merge(
  Layer.succeed(OpenRouterClient.OpenRouterClient, {} as never),
  AiObservabilityDisabled,
);

const channel = (
  sourceChannelId: string,
  name: string,
  fields: Partial<GroupingChannel> = {},
): GroupingChannel => ({
  sourceChannelId,
  name,
  topic: "",
  purpose: "",
  memberCount: 3,
  activeDaysInWindow: 4,
  recentMessageCount: null,
  isArchived: false,
  isPrivate: false,
  isGeneral: false,
  memberSourceIds: [],
  sourceCreatedAtMs: null,
  newestMessageAtMs: NOW,
  sampledMessageCount: null,
  botMessageCount: null,
  humanAuthorCount: null,
  botNames: [],
  activityCoveredSinceMs: null,
  membersUnknown: false,
  kind: "text",
  categoryName: null,
  ...fields,
});

const people = Array.map(
  ["E1", "E2", "E3", "E4", "E5", "E6", "S1", "S2", "S3", "S4", "S5", "S6"],
  (sourceUserId) => ({ sourceUserId, isBot: false, isDeleted: false }),
);

const teamChannels = (prefix: string, names: ReadonlyArray<string>, members: string) =>
  Array.map(names, (name, position) =>
    channel(`${prefix}${position}`, name, {
      topic: `${name.split("-")[0]} team work`,
      memberSourceIds: Array.map(
        [1, 2, 3],
        (offset) => `${members}${((position + offset) % 6) + 1}`,
      ),
    }),
  );

const baseChannels = [
  channel("C00", "general", { isGeneral: true, memberSourceIds: ["E1", "S1"] }),
  ...teamChannels("C1", ENGINEERING, "E"),
  ...teamChannels("C2", SALES, "S"),
  channel("C30", "book-club", { topic: "Monthly books", memberSourceIds: ["E1", "S1"] }),
  channel("C31", "build-alerts", { memberSourceIds: ["E1"] }),
  channel("C33", "deploy-alerts", { memberSourceIds: ["E1", "E2"] }),
  channel("C32", "old-launch", { isArchived: true, memberSourceIds: ["S1", "S2"] }),
];

const groupingInput = (channels: ReadonlyArray<GroupingChannel>): GroupingInput => ({
  providerLabel: "Slack",
  channels,
  people,
  nowMs: NOW,
  windowDays: 30,
});

const communityOf = (partition: Partition, index: number) =>
  Option.getOrThrow(
    Array.findFirst(partition.communities, (community) => community.members.includes(index)),
  ).id;

interface TeamCommunitiesOptions {
  readonly partition: Partition;
  readonly indexOf: (name: string) => number;
}

const teamCommunities = ({ partition, indexOf }: TeamCommunitiesOptions) => ({
  engineering: Array.dedupe(
    Array.map(ENGINEERING, (name) => communityOf(partition, indexOf(name))),
  ),
  sales: Array.dedupe(Array.map(SALES, (name) => communityOf(partition, indexOf(name)))),
});

const runMap = (embeddingModel: Option.Option<string>) =>
  runMapStage({
    importId: IMPORT_ID,
    input: groupingInput(baseChannels),
    embeddingModel,
    dimensions: DIMENSIONS,
  }).pipe(
    Effect.map((mapped) => ({
      ...mapped,
      indexOf: (name: string) =>
        Option.getOrThrow(
          Array.findFirst(mapped.featureSet.features, (feature) => feature.channel.name === name),
        ).index,
    })),
  );

const resetEmbeddings = (fail: boolean) =>
  Effect.sync(() => {
    embeddings.fail = fail;
    embeddings.calls.length = 0;
  });

describe("runMapStage", () => {
  it.effect("clusters two obvious teams with TF-IDF when no embedding model is configured", () =>
    Effect.gen(function* () {
      yield* resetEmbeddings(false);

      const mapped = yield* runMap(Option.none());
      const { engineering, sales } = teamCommunities(mapped);

      expect(embeddings.calls).toEqual([]);
      expect(mapped.embeddingModel).toBeNull();
      expect(mapped.partition.communities.length).toBeGreaterThanOrEqual(2);
      expect(engineering).toHaveLength(1);
      expect(sales).toHaveLength(1);
      expect(engineering).not.toEqual(sales);
      expect(mapped.graph.nodes).not.toContain(mapped.indexOf("general"));
      expect(mapped.graph.nodes).not.toContain(mapped.indexOf("build-alerts"));
      expect(mapped.graph.nodes).toContain(mapped.indexOf("deploy-alerts"));
      expect(mapped.graph.nodes).not.toContain(mapped.indexOf("old-launch"));
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("embeds the graph channels and clusters them by cosine similarity", () =>
    Effect.gen(function* () {
      yield* resetEmbeddings(false);

      const mapped = yield* runMap(Option.some(EMBEDDING_MODEL));
      const { engineering, sales } = teamCommunities(mapped);
      const [call] = embeddings.calls;

      expect(mapped.embeddingModel).toBe(EMBEDDING_MODEL);
      expect(embeddings.calls).toHaveLength(1);
      expect(call.model).toBe(EMBEDDING_MODEL);
      expect(call.dimensions).toBe(DIMENSIONS);
      expect(call.texts).toHaveLength(mapped.graph.nodes.length);
      expect(call.observability.spanName).toBe("slack_grouping_embeddings");
      expect(engineering).toHaveLength(1);
      expect(sales).toHaveLength(1);
      expect(engineering).not.toEqual(sales);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("falls back to TF-IDF when the embeddings fail", () =>
    Effect.gen(function* () {
      yield* resetEmbeddings(true);

      const mapped = yield* runMap(Option.some(EMBEDDING_MODEL));
      const { engineering, sales } = teamCommunities(mapped);

      expect(embeddings.calls).toHaveLength(1);
      expect(mapped.embeddingModel).toBeNull();
      expect(mapped.partition.communities.length).toBeGreaterThanOrEqual(2);
      expect(engineering).not.toEqual(sales);
    }).pipe(Effect.provide(testLayer)),
  );
});

describe("draft map", () => {
  it.effect("restores the graph and partition from an encoded draft", () =>
    Effect.gen(function* () {
      yield* resetEmbeddings(false);

      const mapped = yield* runMap(Option.some(EMBEDDING_MODEL));
      const stored = yield* Schema.encode(Schema.parseJson(DraftMapSchema))(encodeDraftMap(mapped));
      const draftMap = yield* Schema.decodeUnknown(Schema.parseJson(DraftMapSchema))(stored);

      const restored = Option.getOrThrow(
        restoreMap({ input: groupingInput(baseChannels), draftMap }),
      );

      expect(draftMap.embeddingModel).toBe(EMBEDDING_MODEL);
      expect(draftMap.channelIds).toEqual(
        Array.map(mapped.featureSet.features, (feature) => feature.channel.sourceChannelId),
      );
      expect(restored.featureSet).toEqual(mapped.featureSet);
      expect(restored.graph).toEqual(mapped.graph);
      expect(restored.partition).toEqual({ ...mapped.partition, stability: 1 });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("returns none when the channels changed since the draft", () =>
    Effect.gen(function* () {
      yield* resetEmbeddings(false);

      const mapped = yield* runMap(Option.none());
      const draftMap = encodeDraftMap(mapped);
      const added = [...baseChannels, channel("C40", "eng-mobile", { memberSourceIds: ["E1"] })];
      const archived = Array.map(baseChannels, (existing) =>
        existing.name === "eng-infra" ? { ...existing, isArchived: true } : existing,
      );

      expect(restoreMap({ input: groupingInput(added), draftMap })).toEqual(Option.none());
      expect(restoreMap({ input: groupingInput(archived), draftMap })).toEqual(Option.none());
      expect(Option.isSome(restoreMap({ input: groupingInput(baseChannels), draftMap }))).toBe(
        true,
      );
    }).pipe(Effect.provide(testLayer)),
  );
});

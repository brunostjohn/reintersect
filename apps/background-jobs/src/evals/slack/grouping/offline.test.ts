import { OpenRouterClient } from "@effect/ai-openrouter";
import { describe, expect, it } from "@effect/vitest";
import { channelsMovedToGeneral, tokenizeChannelName } from "@reintersect/chat-import/grouping";
import { TypeSafe } from "@reintersect/effect/services";
import { Array, Cause, Effect, Exit, HashSet, Option } from "effect";
import {
  CHAT_IMPORT_GROUPING_EMBEDDING_DIMENSIONS,
  chatImportGroupingConfig,
} from "#chatImport/grouping/config";
import { runMapStage } from "#chatImport/grouping/map";
import {
  isMapReusable,
  OFFLINE_ESCALATION,
  OFFLINE_NAMING_MODEL,
  OFFLINE_STUBS,
  OfflineGroupingLayer,
  offlineNaming,
  stubbedDraft,
} from "#evals/slack/grouping/offline";
import { generateWorkspace } from "#evals/slack/workspace/generator";

const workspace = generateWorkspace({ seed: 1, channelCount: 120 });

const isDefect = <A, E>(exit: Exit.Exit<A, E>) =>
  Exit.match(exit, { onFailure: Cause.isDieType, onSuccess: () => false });

describe("offline grouping stubs", () => {
  it.effect("names every community after its first staying channel and keeps it coherent", () =>
    Effect.gen(function* () {
      const mapped = yield* runMapStage({
        importId: "offline-test",
        input: workspace.input,
        embeddingModel: Option.none(),
        dimensions: CHAT_IMPORT_GROUPING_EMBEDDING_DIMENSIONS,
      });
      const naming = offlineNaming(mapped);
      const channelNames = new Map(
        Array.map(
          mapped.featureSet.features,
          (feature) => [feature.index, feature.channel.name] as const,
        ),
      );
      const movedToGeneral = channelsMovedToGeneral(mapped.featureSet);
      const firstNames = new Map(
        Array.filterMap(mapped.partition.communities, ({ id, members }) =>
          Option.map(
            Array.findFirst(members, (member) => !HashSet.has(movedToGeneral, member)),
            (first) => [id, channelNames.get(first) ?? ""] as const,
          ),
        ),
      );

      expect(naming.model).toBe(OFFLINE_NAMING_MODEL);
      expect(naming.costUsd).toBe(0);
      expect(naming.review).toEqual({ merges: [], renames: [] });
      expect(naming.circles.length).toBeGreaterThan(0);
      expect(
        HashSet.size(
          HashSet.fromIterable(Array.map(naming.circles, (circle) => circle.communityId)),
        ),
      ).toBe(naming.circles.length);
      Array.forEach(naming.circles, (circle) => {
        const firstName = firstNames.get(circle.communityId) ?? "";

        expect(circle.coherent).toBe(true);
        expect(circle.name).toBe(tokenizeChannelName(firstName).tokens.join(" "));
      });
    }).pipe(Effect.provide(OfflineGroupingLayer)),
  );

  it.effect("builds a complete draft whose map the pipeline can restore", () =>
    Effect.gen(function* () {
      const config = yield* chatImportGroupingConfig;

      const { draft, timingsMs } = yield* stubbedDraft({
        importId: "offline-test",
        request: 0,
        workspace,
        config,
        embeddings: false,
        stubs: OFFLINE_STUBS,
      });

      expect(draft.naming.model).toBe(OFFLINE_NAMING_MODEL);
      expect(draft.escalation).toEqual(OFFLINE_ESCALATION);
      expect(draft.map?.embeddingModel).toBeNull();
      expect(Object.keys(timingsMs)).toEqual(["map", "naming"]);
      expect(isMapReusable({ input: workspace.input, draft: Option.some(draft) })).toBe(true);
      expect(isMapReusable({ input: workspace.input, draft: Option.none() })).toBe(false);
    }).pipe(Effect.provide(OfflineGroupingLayer)),
  );

  it.effect("leaves escalation to the pipeline when only naming is stubbed", () =>
    Effect.gen(function* () {
      const config = yield* chatImportGroupingConfig;

      const { draft } = yield* stubbedDraft({
        importId: "offline-test",
        request: 0,
        workspace,
        config,
        embeddings: false,
        stubs: { naming: true, escalation: false },
      });

      expect(draft.naming.model).toBe(OFFLINE_NAMING_MODEL);
      expect(draft.escalation).toBeUndefined();
    }).pipe(Effect.provide(OfflineGroupingLayer)),
  );

  it.effect("refuses every model and classifier request", () =>
    Effect.gen(function* () {
      const openRouter = yield* OpenRouterClient.OpenRouterClient;
      const typeSafe = yield* TypeSafe;

      const embedding = yield* Effect.exit(
        openRouter.client.createEmbeddings({ model: "voyageai/voyage-4-lite", input: ["x"] }),
      );
      const classified = yield* Effect.exit(
        typeSafe.systemOne({ model: "jev-1.13.0", state: {}, questions: {} }),
      );

      expect(isDefect(embedding)).toBe(true);
      expect(isDefect(classified)).toBe(true);
    }).pipe(Effect.provide(OfflineGroupingLayer)),
  );
});

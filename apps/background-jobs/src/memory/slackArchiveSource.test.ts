import { describe, expect, it } from "@effect/vitest";
import { AgentMemory } from "@reintersect/agent-memory";
import { MeilisearchTestLayer } from "@reintersect/effect/test";
import { BRUNO_TEAM_ID, createAllDbsLayer, REINTERSECT_ORG_ID } from "@reintersect/zero/test";
import { Array, Effect, Layer } from "effect";
import { buildSlackArchiveMemorySource } from "#memory/slackArchiveSource";
import { planSlackImportMemory } from "#slackImport/memoryPlan";
import {
  SLACK_MEMORY_IMPORT_ID,
  SLACK_MEMORY_POST_ID,
  seedSlackMemoryArchive,
} from "#testFixtures/slackArchiveMemory";

const testLayer = AgentMemory.DefaultWithoutDependencies.pipe(
  Layer.provideMerge(Layer.mergeAll(createAllDbsLayer({ seed: true }), MeilisearchTestLayer)),
);

describe("planSlackImportMemory", () => {
  it.effect("plans promoted posts and busy channel days newest first", () =>
    Effect.gen(function* () {
      yield* seedSlackMemoryArchive;

      const plan = yield* planSlackImportMemory(SLACK_MEMORY_IMPORT_ID);

      expect(Array.map(plan.units, ({ key }) => key)).toEqual([
        `${BRUNO_TEAM_ID}:C_RANDOM:2026-09-12`,
        SLACK_MEMORY_POST_ID,
        `${BRUNO_TEAM_ID}:C_OPS:2026-09-10`,
      ]);
      expect(plan).toMatchObject({ capped: false, posts: 1, windows: 2 });
    }).pipe(Effect.provide(testLayer)),
  );
});

describe("buildSlackArchiveMemorySource", () => {
  it.effect("renders one channel day without bots, promoted threads or older context", () =>
    Effect.gen(function* () {
      yield* seedSlackMemoryArchive;

      const built = yield* buildSlackArchiveMemorySource({
        currentDate: "2026-09-27",
        importId: SLACK_MEMORY_IMPORT_ID,
        organizationId: REINTERSECT_ORG_ID,
        window: { day: "2026-09-10", slackChannelId: "C_OPS", teamId: BRUNO_TEAM_ID },
      });
      const { source } = built;

      expect(source.mode).toStrictEqual({
        personalExtraction: false,
        sourceKind: "circle_conversation",
      });
      expect(Array.map(source.newMessages, ({ from, text }) => ({ from, text }))).toEqual([
        {
          from: null,
          text: "Author: Kai\n\nThe staging database moves to the new cluster on Friday.",
        },
        { from: "m1", text: "Then I will freeze migrations from Thursday night." },
        { from: null, text: "Author: Kai\n\nWorks for me." },
      ]);
      expect(source.newMessages[0]?.observedOn).toBe("2026-09-10T10:00:00+01:00");
      expect(source.circles).toMatchObject([{ handle: "c1", isPrimary: true }]);
      expect(source.identities.circleIds).toEqual([{ handle: "c1", teamId: BRUNO_TEAM_ID }]);
      expect(source.identities.messageIds[0]).toMatchObject({
        kind: "connector",
        externalRef: "slack:C_OPS:2026-09-10",
        eventId: "sam_ops_1",
        authorMemberId: null,
      });
      expect(built.truncated).toBe(false);
    }).pipe(Effect.provide(testLayer)),
  );
});

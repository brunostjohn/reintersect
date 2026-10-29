import { describe, expect, it } from "@effect/vitest";
import { PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { circleStoryGate } from "@reintersect/effect/schema";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect, Option } from "effect";
import { storyUnitOf } from "./draft.ts";
import { StoryUnitEligibility } from "./types.ts";
import { upsertStoryUnits } from "./upsert.ts";

const SOURCE_KEY = "conv:units-upsert-post";

const UNIT_WHERE = {
  organizationId_sourceKey: { organizationId: REINTERSECT_ORG_ID, sourceKey: SOURCE_KEY },
};

interface DraftOptions {
  readonly text: string;
  readonly eligibility: StoryUnitEligibility;
}

const draftOf = ({ text, eligibility }: DraftOptions) =>
  storyUnitOf({
    organizationId: REINTERSECT_ORG_ID,
    kind: "conversation",
    sourceKey: SOURCE_KEY,
    sourceId: "units-upsert-post",
    gate: Option.some(circleStoryGate("units-upsert-team")),
    eligibility,
    text,
    startedAt: new Date("2026-10-01T09:00:00.000Z"),
    lastActivityAt: new Date("2026-10-02T09:00:00.000Z"),
    participantIds: ["m2", "m1"],
    entityKeys: ["project:pricing"],
    resourceKeys: ["linear:ENG-1"],
  }).draft;

describe("upsertStoryUnits", () => {
  it.effect(
    "inserts, skips unchanged units and resets the embedding only when the text changes",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const inserted = yield* upsertStoryUnits([
          draftOf({ text: "Pricing launch", eligibility: StoryUnitEligibility.Eligible() }),
          draftOf({ text: "Pricing launch", eligibility: StoryUnitEligibility.Eligible() }),
        ]);
        const stored = yield* db.storyUnit.findUniqueOrThrow({ where: UNIT_WHERE });

        expect(inserted).toStrictEqual([
          { sourceKey: SOURCE_KEY, eligible: true, needsEmbedding: true },
        ]);
        expect(stored).toMatchObject({
          kind: "conversation",
          gateKey: "circle:units-upsert-team",
          roomKey: "circle:units-upsert-team",
          eligible: true,
          ineligibleReason: null,
          participantIds: ["m1", "m2"],
          entityKeys: ["project:pricing"],
          resourceKeys: ["linear:ENG-1"],
          startedAt: new Date("2026-10-01T09:00:00.000Z"),
        });

        yield* db.storyUnit.update({
          where: UNIT_WHERE,
          data: { embedding: [0.25, 0.5], embeddingModel: "openai/text-embedding-3-small" },
        });

        const unchanged = yield* upsertStoryUnits([
          draftOf({ text: "Pricing launch", eligibility: StoryUnitEligibility.Eligible() }),
        ]);
        const merged = yield* upsertStoryUnits([
          draftOf({
            text: "Pricing launch",
            eligibility: StoryUnitEligibility.Ineligible({ reason: "mergedConversation" }),
          }),
        ]);
        const kept = yield* db.storyUnit.findUniqueOrThrow({ where: UNIT_WHERE });

        expect(unchanged).toStrictEqual([]);
        expect(merged).toStrictEqual([
          { sourceKey: SOURCE_KEY, eligible: false, needsEmbedding: false },
        ]);
        expect(kept).toMatchObject({
          ineligibleReason: "mergedConversation",
          embedding: [0.25, 0.5],
          embeddingModel: "openai/text-embedding-3-small",
        });

        const rewritten = yield* upsertStoryUnits([
          draftOf({
            text: "Pricing launch moves a week",
            eligibility: StoryUnitEligibility.Eligible(),
          }),
        ]);
        const reset = yield* db.storyUnit.findUniqueOrThrow({ where: UNIT_WHERE });

        expect(rewritten).toStrictEqual([
          { sourceKey: SOURCE_KEY, eligible: true, needsEmbedding: true },
        ]);
        expect(reset).toMatchObject({ embedding: [], embeddingModel: null });
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});

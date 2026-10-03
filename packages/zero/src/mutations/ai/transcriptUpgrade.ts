import { Effect } from "effect";
import { defineEffectMutator } from "#effect/client";
import { UpgradeTranscriptsArgsSchema } from "./schemas.ts";

export const MAX_TRANSCRIPT_UPGRADES = 200;

export const aiTranscriptUpgradeClientMutators = {
  upgradeTranscripts: defineEffectMutator(
    UpgradeTranscriptsArgsSchema,
    Effect.fn("ai.upgradeTranscripts.client")(() => Effect.void),
  ),
};

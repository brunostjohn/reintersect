import type { RootEvent } from "./types";
import { mutators } from "@reintersect/zero";
import { useZero } from "@reintersect/zero-svelte";

const LEGACY_SCHEMA_VERSION = 1;

interface TranscriptUpgradeInputs {
  conversationId: () => string | undefined;
  rootEvents: () => readonly RootEvent[];
  settled: () => boolean;
}

export const hasLegacyReply = (events: readonly RootEvent[]) =>
  events.some(({ assistantMessage }) => assistantMessage?.schemaVersion === LEGACY_SCHEMA_VERSION);

export const useTranscriptUpgrade = ({
  conversationId,
  rootEvents,
  settled,
}: TranscriptUpgradeInputs) => {
  const z = useZero();
  const requested = new Set<string>();

  $effect(() => {
    const id = conversationId();

    if (id === undefined || !settled() || requested.has(id) || !hasLegacyReply(rootEvents())) {
      return;
    }

    requested.add(id);
    z.mutate(mutators.ai.upgradeTranscripts({ conversationId: id }));
  });
};

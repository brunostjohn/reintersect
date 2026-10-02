import type { TranscriptPart } from "@reintersect/database/agentTranscript";
import { untrack } from "svelte";
import { SvelteMap } from "svelte/reactivity";

export const RETAINED_PARTS_LIMIT = 200;

const retained = new SvelteMap<string, TranscriptPart>();

export const retainPart = (itemId: string, part: TranscriptPart) =>
  untrack(() => {
    retained.delete(itemId);
    retained.set(itemId, part);

    const [oldest] = retained.keys();

    if (retained.size > RETAINED_PARTS_LIMIT && oldest !== undefined) retained.delete(oldest);
  });

export const retainedPart = (itemId: string) => retained.get(itemId);

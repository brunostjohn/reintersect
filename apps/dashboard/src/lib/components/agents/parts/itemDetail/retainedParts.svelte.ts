import type { TranscriptPart } from "@reintersect/database/agentTranscript";
import { untrack } from "svelte";
import { SvelteMap } from "svelte/reactivity";

export const RETAINED_PARTS_LIMIT = 200;

const SETTLED_TOOL_STATES: ReadonlySet<string> = new Set([
  "output-available",
  "output-error",
  "output-denied",
]);

const retained = new SvelteMap<string, TranscriptPart>();

const isFinalPart = (part: TranscriptPart) =>
  "toolCallId" in part
    ? SETTLED_TOOL_STATES.has(part.state) && !("preliminary" in part && part.preliminary === true)
    : !("state" in part && part.state === "streaming");

export const retainPart = (itemId: string, part: TranscriptPart) =>
  untrack(() => {
    if (!isFinalPart(part)) return;

    retained.delete(itemId);
    retained.set(itemId, part);

    const [oldest] = retained.keys();

    if (retained.size > RETAINED_PARTS_LIMIT && oldest !== undefined) retained.delete(oldest);
  });

export const retainedPart = (itemId: string) => retained.get(itemId);

import type { RecapPerson } from "@reintersect/recap-svelte";
import type {
  RecapSegmentSlice,
  RecapTranscriptSelection,
} from "@reintersect/recap-svelte/clipboard";
import type { CallTranscriptSegment } from "$lib/components/calls/block/types";
import type { CallRecordParticipant } from "$lib/components/calls/callRecord";
import type { CallQuoteDraft } from "$lib/components/teams/postView/quoteHandoff";
import { readRecapSelection, recapTranscriptQuote } from "@reintersect/recap-svelte/clipboard";
import { Array, Option } from "effect";

const SELECTION_KEYS = new Set(["Shift", "ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"]);

interface RecapQuoteDraftOptions {
  readonly slices: readonly RecapSegmentSlice[];
  readonly segments: readonly CallTranscriptSegment[];
  readonly people: ReadonlyMap<string, RecapPerson>;
  readonly callId: string;
  readonly postId: string;
  readonly timelineOriginMs: number;
}

type SpeakerSource = Pick<CallRecordParticipant, "id" | "kind" | "member">;

export const quotableSpeakers = (
  people: readonly RecapPerson[],
  participants: readonly SpeakerSource[],
) => {
  const unreadable = new Set(
    Array.filterMap(participants, ({ id, kind, member }) =>
      Option.liftPredicate(id, () => kind === "member" && !member),
    ),
  );

  return new Map(
    Array.filterMap(people, (person) =>
      Option.liftPredicate([person.id, person] as const, () => !unreadable.has(person.id)),
    ),
  );
};

export const recapQuoteDraft = ({
  slices,
  segments,
  people,
  callId,
  postId,
  timelineOriginMs,
}: RecapQuoteDraftOptions) =>
  Option.map(
    recapTranscriptQuote({ slices, segments, speakers: people }),
    ({ fromSeq, toSeq, startMs, turns }): CallQuoteDraft => ({
      source: {
        kind: "call",
        id: callId,
        postId,
        fromSeq,
        toSeq,
        startMs,
        spokenAt: Math.round(timelineOriginMs + startMs),
      },
      turns,
    }),
  );

interface ConnectRecapSelectionOptions {
  readonly document: Document;
  readonly onSelection: (selection: RecapTranscriptSelection | null) => void;
}

export const connectRecapSelection = ({ document, onSelection }: ConnectRecapSelectionOptions) => {
  const view = document.defaultView;

  if (!view) return () => undefined;

  const pointer = { fine: true, down: false };
  const frame: { id: number | null } = { id: null };

  const read = () => {
    frame.id = null;
    onSelection(pointer.fine && !pointer.down ? readRecapSelection(document.getSelection()) : null);
  };
  const schedule = () => {
    frame.id ??= view.requestAnimationFrame(read);
  };
  const release = () => {
    pointer.down = false;
    schedule();
  };

  const press = (event: PointerEvent) => {
    pointer.fine = event.pointerType === "mouse";
    pointer.down = event.button === 0;
  };
  const keyUp = (event: KeyboardEvent) => {
    if (!SELECTION_KEYS.has(event.key)) return;

    pointer.fine = true;
    schedule();
  };
  const controller = new AbortController();
  const { signal } = controller;

  document.addEventListener("selectionchange", schedule, { signal });
  document.addEventListener("pointerdown", press, { capture: true, signal });
  document.addEventListener("pointerup", release, { capture: true, signal });
  document.addEventListener("pointercancel", release, { capture: true, signal });
  document.addEventListener("keyup", keyUp, { signal });

  return () => {
    if (frame.id !== null) view.cancelAnimationFrame(frame.id);
    controller.abort();
  };
};

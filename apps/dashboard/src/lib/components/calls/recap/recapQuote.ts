import type { RecapPerson } from "@reintersect/recap-svelte";
import type { RecapCopyOptions } from "@reintersect/recap-svelte/clipboard";
import type { CallClip } from "@reintersect/tiptap/isomorphic";
import type { CallRecordParticipant } from "$lib/components/calls/callRecord";
import { recapCallIdentity, recapClipsOfRange } from "@reintersect/recap-svelte/clipboard";
import { callClipQuoteNode } from "@reintersect/tiptap/isomorphic";
import { Array, Match, Option } from "effect";

const SELECTION_KEYS = new Set(["Shift", "ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"]);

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

const offersToolbar = ({ body }: CallClip) =>
  Match.value(body).pipe(
    Match.tag("transcript", "summary", () => true),
    Match.tag("chat", () => false),
    Match.tag("text", ({ anchor }) => anchor !== null && anchor.kind !== "message"),
    Match.exhaustive,
  );

interface RecapToolbarSelectionOptions {
  readonly range: Range;
  readonly options: RecapCopyOptions;
}

export const recapToolbarSelection = ({ range, options }: RecapToolbarSelectionOptions) =>
  Option.gen(function* () {
    const call = yield* Option.fromNullable(options.call);

    const clips = yield* Option.filter(
      recapClipsOfRange({ range, text: range.toString(), options }),
      (found) => Array.some(found, offersToolbar),
    );
    const identity = Option.fromNullable(recapCallIdentity(call));
    const reply = Option.flatMap(identity, (known) =>
      Array.findFirst(clips, (clip) =>
        offersToolbar(clip) ? callClipQuoteNode({ clip, identity: known }) : Option.none(),
      ),
    );

    return { range, call, clips, reply };
  });

export type RecapToolbarSelection = Option.Option.Value<ReturnType<typeof recapToolbarSelection>>;

interface ConnectRecapSelectionOptions {
  readonly document: Document;
  readonly onSelection: (range: Range | null) => void;
}

const selectedRange = (selection: Selection | null) =>
  !selection || selection.rangeCount === 0 || selection.isCollapsed
    ? null
    : selection.getRangeAt(0);

export const connectRecapSelection = ({ document, onSelection }: ConnectRecapSelectionOptions) => {
  const view = document.defaultView;

  if (!view) return () => undefined;

  const pointer = { fine: true, down: false };
  const frame: { id: number | null } = { id: null };

  const read = () => {
    frame.id = null;
    onSelection(pointer.fine && !pointer.down ? selectedRange(document.getSelection()) : null);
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

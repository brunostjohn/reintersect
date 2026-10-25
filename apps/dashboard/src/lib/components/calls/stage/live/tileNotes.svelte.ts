import type { CallRoomView } from "$lib/components/calls/room/types";
import type { CallMoment } from "$lib/components/calls/types";
import { m } from "@reintersect/copy/messages";
import { Array, Option, pipe } from "effect";
import { watch } from "runed";
import { getContext, setContext } from "svelte";

export const TILE_NOTE_MS = 2400;

export const TILE_NOTE_FRESH_MS = 15_000;

export interface TileNote {
  readonly id: string;
  readonly label: string;
}

type TileNoteRoom = Pick<CallRoomView, "moments" | "timelineOriginMs">;

interface FreshNotesOptions {
  readonly previous: readonly CallMoment[];
  readonly current: readonly CallMoment[];
  readonly originMs: number | null;
  readonly mountedAtMs: number;
  readonly nowMs: number;
}

const ADDRESSEE = /(?:^|[^\p{L}])(?:note for|message for|tell|remind|let)\s+(\p{L}[\p{L}'-]*)/giu;

const NOT_A_NAME: ReadonlySet<string> = new Set([
  "a",
  "all",
  "an",
  "everybody",
  "everyone",
  "her",
  "him",
  "it",
  "later",
  "me",
  "somebody",
  "someone",
  "that",
  "the",
  "them",
  "this",
  "us",
  "you",
]);

const TILE_NOTES_KEY = Symbol("tile-notes");

const capitalized = (name: string) => `${name.charAt(0).toUpperCase()}${name.slice(1)}`;

export const noteAddressee = (text: string) =>
  pipe(
    Array.fromIterable(text.matchAll(ADDRESSEE)),
    Array.findFirst(([, name]) => name !== undefined && !NOT_A_NAME.has(name.toLowerCase())),
    Option.flatMapNullable(([, name]) => name),
    Option.map(capitalized),
    Option.getOrNull,
  );

export const tileNoteLabel = (addressee: string | null) =>
  addressee === null
    ? m.calls_stage_heard_note()
    : m.calls_stage_heard_note_for({ name: addressee });

export const freshNotes = ({
  previous,
  current,
  originMs,
  mountedAtMs,
  nowMs,
}: FreshNotesOptions) =>
  originMs === null
    ? []
    : Array.filter(
        current,
        (moment) =>
          moment.kind === "note" &&
          originMs + moment.atMs >= Math.max(mountedAtMs, nowMs - TILE_NOTE_FRESH_MS) &&
          !Array.some(previous, ({ id }) => id === moment.id),
      );

class TileNotes {
  #shown = $state.raw<ReadonlyMap<string, TileNote>>(new Map());
  readonly #mountedAtMs = Date.now();

  constructor(room: () => TileNoteRoom) {
    watch(
      () => room().moments,
      (current, previous) => {
        if (previous === undefined) return;

        const notes = freshNotes({
          previous,
          current,
          originMs: room().timelineOriginMs,
          mountedAtMs: this.#mountedAtMs,
          nowMs: Date.now(),
        });

        for (const moment of notes) this.#show(moment);
      },
    );
  }

  noteFor(identity: string) {
    return this.#shown.get(identity) ?? null;
  }

  #show({ id, participantIdentity, text }: CallMoment) {
    this.#shown = new Map([
      ...this.#shown,
      [participantIdentity, { id, label: tileNoteLabel(noteAddressee(text)) }],
    ]);
    setTimeout(() => this.#hide(participantIdentity, id), TILE_NOTE_MS);
  }

  #hide(identity: string, id: string) {
    if (this.#shown.get(identity)?.id !== id) return;

    this.#shown = new Map([...this.#shown].filter(([key]) => key !== identity));
  }
}

export const provideTileNotes = (room: () => TileNoteRoom) =>
  setContext(TILE_NOTES_KEY, new TileNotes(room));

export const useTileNote = (identity: () => string) => {
  const notes = getContext<TileNotes | undefined>(TILE_NOTES_KEY);

  return {
    get current() {
      return notes?.noteFor(identity()) ?? null;
    },
  };
};

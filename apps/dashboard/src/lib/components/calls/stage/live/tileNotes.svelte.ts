import type { CallMoment, CallRoomView } from "$lib/components/calls/types";
import { Array } from "effect";
import { watch } from "runed";
import { getContext, setContext } from "svelte";

export const TILE_NOTE_MS = 2400;

export const TILE_NOTE_FRESH_MS = 15_000;

export interface TileNote {
  readonly id: string;
  readonly addressee: string | null;
}

type TileNoteRoom = Pick<CallRoomView, "moments" | "timelineOriginMs">;

interface FreshNotesOptions {
  readonly previous: readonly CallMoment[];
  readonly current: readonly CallMoment[];
  readonly originMs: number | null;
  readonly mountedAtMs: number;
  readonly nowMs: number;
}

const ADDRESSEE =
  /(?:^|[^\p{L}])(?:[Nn]ote for|[Mm]essage for|[Tt]ell|[Rr]emind|[Ll]et)\s+(\p{Lu}[\p{L}'-]*)/u;

const TILE_NOTES_KEY = Symbol("tile-notes");

export const noteAddressee = (text: string) => ADDRESSEE.exec(text)?.[1] ?? null;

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
      [participantIdentity, { id, addressee: noteAddressee(text) }],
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

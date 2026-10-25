import type { CallEcho, CallEchoKind, CallLiveItem } from "$lib/components/calls/types";
import type {
  RecorderNote,
  RecorderNoteKind,
  RecorderSection,
  RecorderSectionStart,
} from "./types";
import { Array, Option, pipe } from "effect";

export const NOTES_PER_SECTION = 3;

const ECHO_NOTE_KINDS: Partial<Record<CallEchoKind, RecorderNoteKind>> = {
  decision: "decided",
  commitment: "open",
  pastCall: "lastTime",
};

interface SectionIndexOptions {
  readonly starts: readonly RecorderSectionStart[];
  readonly atMs: number;
}

export const sectionIdAt = ({ starts, atMs }: SectionIndexOptions) =>
  pipe(
    starts,
    Array.findLast((start) => start.startMs <= atMs),
    Option.orElse(() => Array.head(starts)),
    Option.map(({ id }) => id),
    Option.getOrNull,
  );

export const echoNote = (echo: CallEcho) =>
  Option.map(
    Option.fromNullable(ECHO_NOTE_KINDS[echo.kind]),
    (kind): RecorderNote => ({
      id: `echo:${echo.id}`,
      kind,
      title: echo.text,
      atMs: echo.observedAt,
    }),
  );

export interface BuildSectionsOptions {
  readonly starts: readonly RecorderSectionStart[];
  readonly items: readonly CallLiveItem[];
  readonly echoes: readonly CallEcho[];
  readonly anchoredNotes: ReadonlyMap<string, readonly RecorderNote[]>;
}

export const buildSections = ({ starts, items, echoes, anchoredNotes }: BuildSectionsOptions) => {
  const live = Array.filter(items, ({ status }) => status !== "dismissed");
  const itemsBySection = Array.groupBy(
    live,
    (item) => sectionIdAt({ starts, atMs: item.atMs }) ?? "",
  );
  const echoNotes = Array.groupBy(
    Array.filterMap(echoes, (echo) =>
      Option.map(echoNote(echo), (note) => ({
        note,
        section: sectionIdAt({ starts, atMs: echo.atMs ?? Number.POSITIVE_INFINITY }) ?? "",
      })),
    ),
    ({ section }) => section,
  );

  return Array.map(
    starts,
    (start, index): RecorderSection => ({
      ...start,
      current: index === starts.length - 1,
      items: itemsBySection[start.id] ?? [],
      notes: pipe(
        [
          ...(anchoredNotes.get(start.id) ?? []),
          ...Array.map(echoNotes[start.id] ?? [], ({ note }) => note),
        ],
        Array.dedupeWith((left, right) => left.id === right.id),
        Array.take(NOTES_PER_SECTION),
      ),
    }),
  );
};

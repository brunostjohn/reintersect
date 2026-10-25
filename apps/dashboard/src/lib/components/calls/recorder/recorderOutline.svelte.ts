import type { CallContext } from "$lib/components/calls/panel/context/types";
import type { CallHeadline, CallTopics } from "$lib/components/calls/types";
import type { RecorderNote, RecorderSectionStart } from "./types";
import { Array, Option } from "effect";
import { watch } from "runed";

export const OPENING_SECTION_ID = "opening";

export const SECTION_LEAD_MS = 60_000;

interface RecorderOutlineOptions {
  readonly headline: () => CallHeadline | null;
  readonly topics: () => CallTopics | null;
  readonly context: () => CallContext | undefined;
}

const OPENING: RecorderSectionStart = { id: OPENING_SECTION_ID, heading: null, startMs: 0 };

const sameText = (left: string, right: string) =>
  left.trim().toLocaleLowerCase() === right.trim().toLocaleLowerCase();

const sentenceCase = (text: string) => text.charAt(0).toLocaleUpperCase() + text.slice(1);

const openingNotes = ({ open, lastCall }: CallContext) => [
  ...Array.map(
    open,
    (commitment): RecorderNote => ({
      id: `open:${commitment.memoryId}`,
      kind: "open",
      title: commitment.text,
      atMs: commitment.dueAt,
    }),
  ),
  ...Option.match(Option.fromNullable(lastCall), {
    onNone: () => [],
    onSome: (call): RecorderNote[] => [
      {
        id: `last:${call.callId}`,
        kind: "lastTime",
        title: call.headline,
        atMs: call.endedAt,
      },
    ],
  }),
];

const relatedNotes = ({ related }: CallContext) =>
  Array.filterMap(related, (row) => {
    if (row.kind !== "decision" && row.kind !== "commitment") return Option.none();

    return Option.some<RecorderNote>({
      id: `related:${row.id}`,
      kind: row.kind === "decision" ? "decided" : "open",
      title: row.title,
      atMs: row.at,
    });
  });

export class RecorderOutline {
  #starts = $state.raw<Array.NonEmptyReadonlyArray<RecorderSectionStart>>([OPENING]);
  #notes = $state.raw<ReadonlyMap<string, readonly RecorderNote[]>>(new Map());
  #headline: string | null = null;
  #provisional = false;
  #topic: string | null = null;
  readonly #anchored = new Set<string>();

  constructor(options: RecorderOutlineOptions) {
    watch(options.topics, (topics) => {
      if (topics !== null) this.#observeTopic(Option.getOrNull(Array.head(topics.topics)));
    });
    watch(options.headline, (headline) => {
      if (headline !== null) this.#observeHeadline(headline);
    });
    watch(options.context, (context) => {
      if (context === undefined) return;

      this.#anchor(OPENING_SECTION_ID, openingNotes(context));
      this.#anchor(this.#currentId, relatedNotes(context));
    });
  }

  get starts() {
    return this.#starts;
  }

  get notes() {
    return this.#notes;
  }

  get #currentId() {
    return Array.lastNonEmpty(this.#starts).id;
  }

  #observeTopic(topic: string | null) {
    this.#topic = topic;

    if (!this.#provisional || topic === null) return;

    this.#provisional = false;
    this.#retitleCurrent(topic);
  }

  #observeHeadline({ text, atMs }: CallHeadline) {
    if (this.#headline !== null && sameText(this.#headline, text)) return;

    const heading = this.#topic ?? sentenceCase(text);
    const current = Array.lastNonEmpty(this.#starts);

    this.#headline = text;
    this.#provisional = this.#topic === null;

    if (current.heading === null) {
      this.#retitleCurrent(heading);
      return;
    }

    this.#starts = Array.append(this.#starts, {
      id: `topic:${atMs}`,
      heading,
      startMs: Math.max(current.startMs + 1, atMs - SECTION_LEAD_MS),
    });
  }

  #retitleCurrent(heading: string) {
    this.#starts = Array.modifyNonEmptyLast(this.#starts, (start) => ({ ...start, heading }));
  }

  #anchor(sectionId: string, notes: readonly RecorderNote[]) {
    const fresh = Array.filter(notes, ({ id }) => !this.#anchored.has(id));

    if (fresh.length === 0) return;

    for (const { id } of fresh) this.#anchored.add(id);

    this.#notes = new Map([
      ...this.#notes,
      [sectionId, [...(this.#notes.get(sectionId) ?? []), ...fresh]],
    ]);
  }
}

export const useRecorderOutline = (options: RecorderOutlineOptions) => new RecorderOutline(options);

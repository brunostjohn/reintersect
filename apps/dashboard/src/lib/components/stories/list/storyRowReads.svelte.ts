import type {
  StoryChipView,
  StoryOutsideRead,
  StoryPersonRead,
  StoryReadRow,
  StoryRowFacesView,
} from "./types";
import { Array, Option } from "effect";
import { untrack } from "svelte";
import { SvelteSet } from "svelte/reactivity";
import { CardReads } from "$lib/components/circleChat/chat/streamCards.svelte";
import {
  storyChipView,
  storyOutsidePeople,
  storyRowFaceView,
  storyRowOutsideIds,
  storyRowPersonIds,
  storyRowSettled,
  storyWaitingPersonId,
} from "./storyRows";

interface StoryRowReadsOptions<TRow extends StoryReadRow> {
  readonly rows: () => ReadonlyArray<TRow>;
  readonly viewerId: () => string;
}

interface PresentOptions<TView, TRow> {
  readonly cache: Map<string, TView>;
  readonly row: TRow;
  readonly build: () => TView;
}

interface SettledName {
  readonly settled: boolean;
  readonly label: { readonly name: string } | null;
}

interface DecideOptions {
  readonly decided: Map<string, Option.Option<string>>;
  readonly id: string;
  readonly read: SettledName | undefined;
}

const NOTHING_HELD: ReadonlySet<string> = new Set();

export class StoryRowReads<TRow extends StoryReadRow> {
  readonly #people = new CardReads<StoryPersonRead>();
  readonly #outside = new CardReads<StoryOutsideRead>();
  readonly #released = new SvelteSet<string>();
  readonly #chips = new Map<string, StoryChipView>();
  readonly #faces = new Map<string, StoryRowFacesView>();
  readonly #named = new Map<string, Option.Option<string>>();
  readonly #outsideNamed = new Map<string, Option.Option<string>>();
  readonly #viewerId: () => string;
  readonly #personIds: ReadonlyArray<string>;
  readonly #outsideIds: ReadonlyArray<string>;
  readonly #held: ReadonlySet<string>;

  constructor({ rows, viewerId }: StoryRowReadsOptions<TRow>) {
    this.#viewerId = viewerId;
    this.#personIds = $derived(storyRowPersonIds(rows(), viewerId()));
    this.#outsideIds = $derived(storyRowOutsideIds(rows()));

    const arrived = $derived(Array.filter(rows(), ({ id }) => !this.#released.has(id)));
    const ready = $derived(Array.every(arrived, (row) => this.#settled(row)));

    this.#held = $derived(ready ? NOTHING_HELD : new Set(Array.map(arrived, ({ id }) => id)));

    $effect(() => {
      if (!ready) return;

      const fresh = arrived;
      const loaded = new Set(Array.map(rows(), ({ id }) => id));

      untrack(() => {
        for (const { id } of fresh) this.#released.add(id);
        for (const id of Array.filter([...this.#released], (key) => !loaded.has(key))) {
          this.#released.delete(id);
        }
      });
    });

    $effect(() => {
      const loaded = new Set(Array.map(rows(), ({ id }) => id));

      untrack(() => {
        for (const cache of [this.#chips, this.#faces]) {
          for (const id of Array.filter([...cache.keys()], (key) => !loaded.has(key))) {
            cache.delete(id);
          }
        }
      });
    });
  }

  #settled = (row: TRow) =>
    storyRowSettled({
      row,
      viewerId: this.#viewerId(),
      settled: (memberId) => this.#people.get(memberId)?.settled === true,
      outsideSettled: (personId) => this.#outside.get(personId)?.settled === true,
    });

  #present = <TView>({ cache, row, build }: PresentOptions<TView, TRow>) => {
    const settled = this.#settled(row);
    const last = cache.get(row.id);

    if (!settled && last !== undefined) return last;

    const view = build();

    if (settled) cache.set(row.id, view);

    return view;
  };

  #decide = ({ decided, id, read }: DecideOptions) => {
    const known = decided.get(id);

    if (known !== undefined) return known;
    if (read === undefined || !read.settled) return Option.none<string>();

    const name = Option.fromNullable(read.label?.name);
    decided.set(id, name);

    return name;
  };

  #nameOf = (memberId: string) =>
    this.#decide({ decided: this.#named, id: memberId, read: this.#people.get(memberId) });

  #outsideNameOf = (personId: string) =>
    this.#decide({ decided: this.#outsideNamed, id: personId, read: this.#outside.get(personId) });

  #outsideOf = (row: TRow) => storyOutsidePeople({ row, nameOf: this.#outsideNameOf });

  get people() {
    return this.#people;
  }

  get outside() {
    return this.#outside;
  }

  get personIds() {
    return this.#personIds;
  }

  get outsideIds() {
    return this.#outsideIds;
  }

  get held() {
    return this.#held;
  }

  chipFor = (row: TRow) =>
    this.#present({
      cache: this.#chips,
      row,
      build: () => {
        const viewerId = this.#viewerId();
        const firstName = Option.flatMap(storyWaitingPersonId(row, viewerId), this.#nameOf);

        return storyChipView({ row, viewerId, firstName, outside: this.#outsideOf(row) });
      },
    });

  facesFor = (row: TRow) =>
    this.#present({
      cache: this.#faces,
      row,
      build: () =>
        storyRowFaceView({
          participantMemberIds: row.participantMemberIds,
          outside: this.#outsideOf(row),
          viewerId: this.#viewerId(),
          faceUserOf: (memberId) => this.#people.get(memberId)?.label?.user ?? undefined,
        }),
    });
}

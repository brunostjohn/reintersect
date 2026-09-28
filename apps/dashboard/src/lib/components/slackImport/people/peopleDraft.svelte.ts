import type { SlackImportPersonRow } from "$lib/components/slackImport/types";
import type { PersonStatus } from "./personStatus";
import { Array, Match, Option } from "effect";
import { SvelteSet } from "svelte/reactivity";
import { isInvitable, personEmail, personStatus } from "./personStatus";

export const PEOPLE_FILTERS = ["all", "invite", "here", "guests"] as const;

export type PeopleFilter = (typeof PEOPLE_FILTERS)[number];

export interface PersonEntry {
  readonly person: SlackImportPersonRow;
  readonly status: PersonStatus;
  readonly email: string;
  readonly selectable: boolean;
}

const toEntry = (person: SlackImportPersonRow) => {
  const status = personStatus(person);

  return { person, status, email: personEmail(person), selectable: isInvitable(status) };
};

const matchesFilter = (entry: PersonEntry, filter: PeopleFilter) =>
  Match.value(filter).pipe(
    Match.when("all", () => true),
    Match.when("invite", () => entry.selectable),
    Match.when("here", () => entry.status === "alreadyHere"),
    Match.when("guests", () => entry.person.isGuest),
    Match.exhaustive,
  );

const matchesSearch = (entry: PersonEntry, needle: string) =>
  needle.length === 0 ||
  Array.some([entry.person.displayName, entry.person.realName, entry.email], (field) =>
    field.toLowerCase().includes(needle),
  );

export class PeopleDraft {
  readonly #people: () => readonly SlackImportPersonRow[];
  readonly #selected = new SvelteSet<string>();
  readonly #seen = new Set<string>();

  search = $state("");
  filter = $state<PeopleFilter>("all");

  readonly #entries = $derived.by(() => Array.map(this.#people(), toEntry));
  readonly #needle = $derived(this.search.trim().toLowerCase());
  readonly #visible = $derived(
    Array.filter(
      this.#entries,
      (entry) => matchesFilter(entry, this.filter) && matchesSearch(entry, this.#needle),
    ),
  );
  readonly #selectableVisible = $derived(Array.filter(this.#visible, (entry) => entry.selectable));
  readonly #personIds = $derived(
    Array.map(
      Array.filter(
        this.#entries,
        (entry) => entry.selectable && this.#selected.has(entry.person.id),
      ),
      (entry) => entry.person.id,
    ),
  );
  readonly #alreadyHereCount = $derived(
    Array.filter(this.#entries, (entry) => entry.status === "alreadyHere").length,
  );
  readonly #allVisibleSelected = $derived(
    Array.isNonEmptyReadonlyArray(this.#selectableVisible) &&
      Array.every(this.#selectableVisible, (entry) => this.#selected.has(entry.person.id)),
  );
  readonly #someVisibleSelected = $derived(
    Array.some(this.#selectableVisible, (entry) => this.#selected.has(entry.person.id)),
  );

  constructor(people: () => readonly SlackImportPersonRow[]) {
    this.#people = people;
  }

  get entries() {
    return this.#entries;
  }

  get visible() {
    return this.#visible;
  }

  get selectableVisibleCount() {
    return this.#selectableVisible.length;
  }

  get personIds() {
    return this.#personIds;
  }

  get inviteCount() {
    return this.#personIds.length;
  }

  get alreadyHereCount() {
    return this.#alreadyHereCount;
  }

  get allVisibleSelected() {
    return this.#allVisibleSelected;
  }

  get someVisibleSelected() {
    return this.#someVisibleSelected;
  }

  seed = (people: readonly SlackImportPersonRow[]) => {
    for (const entry of Array.map(people, toEntry)) {
      if (!entry.selectable || this.#seen.has(entry.person.id)) continue;

      this.#seen.add(entry.person.id);
      if (!entry.person.isGuest) this.#selected.add(entry.person.id);
    }
  };

  isSelected = (id: string) => this.#selected.has(id);

  toggle = (id: string) => {
    if (this.#selected.has(id)) this.#selected.delete(id);
    else this.#selected.add(id);
  };

  toggleAllVisible = () => {
    const select = !this.#allVisibleSelected;

    for (const entry of this.#selectableVisible) {
      if (select) this.#selected.add(entry.person.id);
      else this.#selected.delete(entry.person.id);
    }
  };

  setFilter = (value: string) => {
    const next = Array.findFirst(PEOPLE_FILTERS, (filter) => filter === value);
    if (Option.isSome(next)) this.filter = next.value;
  };
}

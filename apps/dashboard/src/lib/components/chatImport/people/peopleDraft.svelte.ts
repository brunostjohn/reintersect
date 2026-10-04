import type { ChatImportPersonRow } from "$lib/components/chatImport/types";
import type { PersonStatus } from "./personStatus";
import { Array, HashMap, Match, Option } from "effect";
import { SvelteSet } from "svelte/reactivity";
import { MemberMatchDraft } from "./memberMatchDraft.svelte";
import { isInvitable, personEmail, personStatus } from "./personStatus";

export const PEOPLE_FILTERS = ["all", "invite", "here", "guests", "suggested"] as const;

export type PeopleFilter = (typeof PEOPLE_FILTERS)[number];

export interface PersonEntry {
  readonly person: ChatImportPersonRow;
  readonly status: PersonStatus;
  readonly email: string;
  readonly selectable: boolean;
}

const toEntry = (person: ChatImportPersonRow) => {
  const status = personStatus(person);

  return { person, status, email: personEmail(person), selectable: isInvitable(status) };
};

const matchesSearch = (entry: PersonEntry, needle: string) =>
  needle.length === 0 ||
  Array.some([entry.person.displayName, entry.person.realName, entry.email], (field) =>
    field.toLowerCase().includes(needle),
  );

export class PeopleDraft {
  readonly #people: () => readonly ChatImportPersonRow[];
  readonly #matches = new MemberMatchDraft(() => this.#people());
  readonly #selected = new SvelteSet<string>();
  readonly #seen = new Set<string>();
  #filter = $state<PeopleFilter>("all");

  search = $state("");

  readonly #entries = $derived.by(() => Array.map(this.#people(), toEntry));
  readonly #byId = $derived(
    HashMap.fromIterable(Array.map(this.#entries, (entry) => [entry.person.id, entry] as const)),
  );
  readonly #activeFilter = $derived(
    this.#filter === "suggested" && this.#matches.suggestedCount === 0 ? "all" : this.#filter,
  );
  readonly #needle = $derived(this.search.trim().toLowerCase());
  readonly #visible = $derived(
    Array.filter(
      this.#entries,
      (entry) => this.#inFilter(entry) && matchesSearch(entry, this.#needle),
    ),
  );
  readonly #selectableVisible = $derived(
    Array.filter(this.#visible, (entry) => this.#invitable(entry)),
  );
  readonly #personIds = $derived(
    Array.map(
      Array.filter(
        this.#entries,
        (entry) => this.#invitable(entry) && this.#selected.has(entry.person.id),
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

  constructor(people: () => readonly ChatImportPersonRow[]) {
    this.#people = people;
  }

  get matches() {
    return this.#matches;
  }

  get filter() {
    return this.#activeFilter;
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

  get hereCount() {
    return this.#alreadyHereCount + this.#matches.pairs.length;
  }

  get allVisibleSelected() {
    return this.#allVisibleSelected;
  }

  get someVisibleSelected() {
    return this.#someVisibleSelected;
  }

  seed = (people: readonly ChatImportPersonRow[]) => {
    for (const entry of Array.map(people, toEntry)) {
      if (!entry.selectable || this.#seen.has(entry.person.id)) continue;

      this.#seen.add(entry.person.id);
      if (!entry.person.isGuest) this.#selected.add(entry.person.id);
    }
  };

  entryOf = (id: string) => HashMap.get(this.#byId, id);

  isSelected = (id: string) => this.#selected.has(id);

  statusOf = ({ person, status }: PersonEntry) =>
    this.#matches.isMatched(person.id) ? "alreadyHere" : status;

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
    if (Option.isSome(next)) this.#filter = next.value;
  };

  #invitable({ person, selectable }: PersonEntry) {
    return selectable && !this.#matches.isMatched(person.id);
  }

  #inFilter(entry: PersonEntry) {
    return Match.value(this.#activeFilter).pipe(
      Match.when("all", () => true),
      Match.when("invite", () => this.#invitable(entry)),
      Match.when("here", () => this.statusOf(entry) === "alreadyHere"),
      Match.when("guests", () => entry.person.isGuest),
      Match.when("suggested", () => this.#matches.isSuggested(entry.person.id)),
      Match.exhaustive,
    );
  }
}

import type { ChatImportMethod, ChatImportPersonRow } from "$lib/components/chatImport/types";
import type { DiscordPeopleFilter, DiscordPersonEntry, PosterChannel } from "./types";
import { Array, HashMap, HashSet, Option } from "effect";
import { SvelteMap, SvelteSet } from "svelte/reactivity";
import { MemberMatchDraft } from "$lib/components/chatImport/people/memberMatchDraft.svelte";
import { isAlreadyHere, personEmail } from "$lib/components/chatImport/people/personStatus";
import {
  canBeAllowed,
  matchedMemberName,
  matchesPersonSearch,
  recentPosterIds,
} from "./discordPeople";

const DISCORD_PEOPLE_FILTERS = [
  "recent",
  "others",
  "suggested",
] as const satisfies readonly DiscordPeopleFilter[];

const OTHER_GROUP = {
  recent: "others",
  others: "recent",
} as const satisfies Record<Exclude<DiscordPeopleFilter, "suggested">, DiscordPeopleFilter>;

const toEntry = (recent: HashSet.HashSet<string>) => (person: ChatImportPersonRow) => ({
  person,
  recent: HashSet.has(recent, person.sourceUserId),
  here: isAlreadyHere(person),
  selectable: canBeAllowed(person),
});

export interface DiscordPeopleDraftOptions {
  readonly people: () => readonly ChatImportPersonRow[];
  readonly channels: () => readonly PosterChannel[];
  readonly source: () => ChatImportMethod;
  readonly failedIds: () => HashSet.HashSet<string>;
}

export class DiscordPeopleDraft {
  readonly #people: () => readonly ChatImportPersonRow[];
  readonly #channels: () => readonly PosterChannel[];
  readonly #source: () => ChatImportMethod;
  readonly #failedIds: () => HashSet.HashSet<string>;
  readonly #matches = new MemberMatchDraft(() => this.#people());
  readonly #selected = new SvelteSet<string>();
  readonly #emails = new SvelteMap<string, string>();
  readonly #retyped = new SvelteSet<string>();
  #seen = HashSet.empty<string>();
  #filter = $state<DiscordPeopleFilter>("recent");

  search = $state("");

  readonly #recentIds = $derived.by(() => recentPosterIds(this.#channels(), this.#source()));
  readonly #entries = $derived.by(() => Array.map(this.#people(), toEntry(this.#recentIds)));
  readonly #byId = $derived(
    HashMap.fromIterable(Array.map(this.#entries, (entry) => [entry.person.id, entry] as const)),
  );
  readonly #recentCount = $derived(Array.filter(this.#entries, (entry) => entry.recent).length);
  readonly #hereCount = $derived(Array.filter(this.#entries, (entry) => entry.here).length);
  readonly #homeFilter = $derived(this.#recentCount > 0 ? "recent" : "others");
  readonly #activeFilter = $derived(
    this.#filter === "suggested" && this.#matches.suggestedCount === 0
      ? this.#homeFilter
      : this.#filter,
  );
  readonly #otherFilter = $derived(
    this.#activeFilter === "suggested" ? this.#homeFilter : OTHER_GROUP[this.#activeFilter],
  );
  readonly #needle = $derived(this.search.trim().toLowerCase());
  readonly #searched = $derived(
    Array.filter(this.#entries, (entry) =>
      matchesPersonSearch({
        person: entry.person,
        email: this.#emails.get(entry.person.id) ?? "",
        needle: this.#needle,
      }),
    ),
  );
  readonly #visible = $derived(
    Array.filter(this.#searched, (entry) => this.#inFilter(entry, this.#activeFilter)),
  );
  readonly #elsewhereCount = $derived(
    Array.filter(this.#searched, (entry) => this.#inFilter(entry, this.#otherFilter)).length,
  );
  readonly #selectableVisible = $derived(
    Array.filter(
      this.#visible,
      (entry) => entry.selectable && !this.#matches.isMatched(entry.person.id),
    ),
  );
  readonly #allowPersonIds = $derived(
    Array.filterMap(this.#entries, ({ person, selectable }) =>
      Option.liftPredicate(
        person.id,
        (id) => selectable && this.#selected.has(id) && !this.#matches.isMatched(id),
      ),
    ),
  );
  readonly #emailInvites = $derived(
    Array.filterMap(this.#allowPersonIds, (personId) =>
      Option.map(Option.fromNullable(this.#emails.get(personId)), (email) => ({
        personId,
        email,
      })),
    ),
  );
  readonly #allVisibleSelected = $derived(
    Array.isNonEmptyReadonlyArray(this.#selectableVisible) &&
      Array.every(this.#selectableVisible, (entry) => this.#selected.has(entry.person.id)),
  );
  readonly #someVisibleSelected = $derived(
    Array.some(this.#selectableVisible, (entry) => this.#selected.has(entry.person.id)),
  );

  constructor({ people, channels, source, failedIds }: DiscordPeopleDraftOptions) {
    this.#people = people;
    this.#channels = channels;
    this.#source = source;
    this.#failedIds = failedIds;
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

  get elsewhereCount() {
    return this.#elsewhereCount;
  }

  get selectableVisibleCount() {
    return this.#selectableVisible.length;
  }

  get allowPersonIds() {
    return this.#allowPersonIds;
  }

  get emailInvites() {
    return this.#emailInvites;
  }

  get selectedCount() {
    return this.#allowPersonIds.length;
  }

  get recentCount() {
    return this.#recentCount;
  }

  get othersCount() {
    return this.#entries.length - this.#recentCount;
  }

  get hereCount() {
    return this.#hereCount;
  }

  get allVisibleSelected() {
    return this.#allVisibleSelected;
  }

  get someVisibleSelected() {
    return this.#someVisibleSelected;
  }

  get otherFilter() {
    return this.#otherFilter;
  }

  seed = (people: readonly ChatImportPersonRow[]) => {
    const first = HashSet.size(this.#seen) === 0;
    const entries = Array.map(people, toEntry(this.#recentIds));

    for (const entry of entries) {
      if (HashSet.has(this.#seen, entry.person.id)) continue;

      this.#seen = HashSet.add(this.#seen, entry.person.id);
      if (!entry.selectable) continue;

      const email = personEmail(entry.person);
      if (email.length > 0) this.#emails.set(entry.person.id, email);
      if (entry.recent || email.length > 0) this.#selected.add(entry.person.id);
    }

    if (
      first &&
      Array.isNonEmptyReadonlyArray(entries) &&
      !Array.some(entries, (entry) => entry.recent)
    ) {
      this.#filter = "others";
    }
  };

  entryOf = (id: string) => HashMap.get(this.#byId, id);

  isSelected = (id: string) => this.#selected.has(id);

  emailOf = (id: string) => this.#emails.get(id) ?? "";

  memberNameOf = ({ person, here }: DiscordPersonEntry) =>
    here
      ? matchedMemberName(person)
      : Option.match(this.#matches.memberOf(person.id), {
          onNone: () => "",
          onSome: ({ name }) => name,
        });

  statusOf = ({ person, here }: DiscordPersonEntry) => {
    if (here || this.#matches.isMatched(person.id)) return "alreadyHere";
    if (!this.#selected.has(person.id)) return "notComing";
    if (!this.#emails.has(person.id)) return "canJoin";
    if (HashSet.has(this.#failedIds(), person.id) && !this.#retyped.has(person.id)) return "failed";

    return "emailed";
  };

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

  setEmail = (id: string, email: string) => {
    this.#emails.set(id, email.trim());
    this.#selected.add(id);
    this.#retyped.add(id);
  };

  removeEmail = (id: string) => {
    this.#emails.delete(id);
    this.#retyped.add(id);
  };

  setFilter = (value: string) => {
    const next = Array.findFirst(DISCORD_PEOPLE_FILTERS, (filter) => filter === value);
    if (Option.isSome(next)) this.#filter = next.value;
  };

  #inFilter({ person, recent }: DiscordPersonEntry, filter: DiscordPeopleFilter) {
    if (filter === "suggested") return this.#matches.isSuggested(person.id);

    return recent === (filter === "recent");
  }
}

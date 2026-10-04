import type { ChatImportPersonRow } from "$lib/components/chatImport/types";
import type { MemberMatch, MemberSuggestion } from "./types";
import { Array, HashMap, HashSet, Option, pipe } from "effect";
import { SvelteMap, SvelteSet } from "svelte/reactivity";
import { isAlreadyHere } from "./personStatus";

type SuggestionFacts = Pick<ChatImportPersonRow, "id" | "suggestedMemberId" | "suggestedMember">;

const suggestionOf = ({ id, suggestedMemberId, suggestedMember }: SuggestionFacts) =>
  pipe(
    Option.fromNullable(suggestedMemberId),
    Option.flatMap((memberId) =>
      Option.map(Option.fromNullable(suggestedMember?.user), ({ name, email, image }) => ({
        personId: id,
        memberId,
        name,
        email,
        imageUrl: image ?? null,
      })),
    ),
  );

const sameMember = (left: MemberSuggestion, right: MemberSuggestion) =>
  left.memberId === right.memberId;

export class MemberMatchDraft {
  readonly #people: () => readonly ChatImportPersonRow[];
  readonly #matches = new SvelteMap<string, MemberMatch>();
  readonly #dismissed = new SvelteSet<string>();

  readonly #open = $derived.by(() =>
    Array.filter(this.#people(), (person) => !isAlreadyHere(person)),
  );
  readonly #pairs = $derived(
    Array.filterMap(this.#open, ({ id }) =>
      Option.map(Option.fromNullable(this.#matches.get(id)), ({ memberId }) => ({
        personId: id,
        memberId,
      })),
    ),
  );
  readonly #takenMemberIds = $derived.by(() =>
    HashSet.fromIterable([
      ...Array.filterMap(this.#people(), ({ matchedMemberId }) =>
        Option.fromNullable(matchedMemberId),
      ),
      ...Array.map(this.#pairs, ({ memberId }) => memberId),
    ]),
  );
  readonly #suggestions = $derived(Array.filterMap(this.#open, suggestionOf));
  readonly #suggestionsById = $derived(
    HashMap.fromIterable(
      Array.map(this.#suggestions, (suggestion) => [suggestion.personId, suggestion] as const),
    ),
  );
  readonly #pending = $derived(
    Array.filter(this.#suggestions, (suggestion) => this.#isPending(suggestion)),
  );
  readonly #dismissedIds = $derived(
    Array.filterMap(this.#suggestions, ({ personId }) =>
      Option.liftPredicate(personId, (id) => this.#dismissed.has(id) && !this.#matches.has(id)),
    ),
  );

  constructor(people: () => readonly ChatImportPersonRow[]) {
    this.#people = people;
  }

  get pairs() {
    return this.#pairs;
  }

  get takenMemberIds() {
    return this.#takenMemberIds;
  }

  get pending() {
    return this.#pending;
  }

  get suggestedCount() {
    return this.#suggestions.length;
  }

  get dismissedSuggestionPersonIds() {
    return this.#dismissedIds;
  }

  isMatched = (personId: string) => this.#matches.has(personId);

  memberOf = (personId: string) => Option.fromNullable(this.#matches.get(personId));

  isSuggested = (personId: string) => HashMap.has(this.#suggestionsById, personId);

  pendingFor = (personId: string) =>
    Option.filter(HashMap.get(this.#suggestionsById, personId), (suggestion) =>
      this.#isPending(suggestion),
    );

  match = (personId: string, member: MemberMatch) => {
    this.#matches.set(personId, member);
  };

  accept = (personId: string) => {
    const suggestion = this.pendingFor(personId);

    if (Option.isSome(suggestion)) this.#accept(suggestion.value);
  };

  acceptAll = () => {
    for (const suggestion of Array.dedupeWith(this.#pending, sameMember)) this.#accept(suggestion);
  };

  reject = (personId: string) => {
    const matched = this.#matches.get(personId);
    const suggested = Option.exists(
      HashMap.get(this.#suggestionsById, personId),
      ({ memberId }) => matched === undefined || matched.memberId === memberId,
    );

    if (suggested) this.#dismissed.add(personId);
    this.#matches.delete(personId);
  };

  #accept({ personId, memberId, name }: MemberSuggestion) {
    this.#matches.set(personId, { memberId, name });
  }

  #isPending({ personId, memberId }: MemberSuggestion) {
    const reviewed = this.#dismissed.has(personId) || this.#matches.has(personId);

    return !(reviewed || HashSet.has(this.#takenMemberIds, memberId));
  }
}

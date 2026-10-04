import type {
  MemberProfile,
  NormalizedIdentity,
  PersonProfile,
  SuggestionMember,
  SuggestionPerson,
} from "#chatImport/memberSuggestions/types";
import { Array, HashSet, Option, pipe } from "effect";
import {
  normalizeEmailLocalPart,
  normalizeIdentity,
} from "#chatImport/memberSuggestions/normalize";

const FUSED_MIN_LENGTH = 5;

const EMAIL_MIN_LENGTH = 3;

export const characters = (text: string) => Array.fromIterable(text);

export const initialOf = (variants: ReadonlyArray<string>) =>
  Option.map(Array.head(variants), (primary) => primary.slice(0, 1));

const multiLetterWords = (identity: NormalizedIdentity) =>
  Array.filter(identity.words, (variants) =>
    Option.exists(Array.head(variants), (primary) => characters(primary).length > 1),
  );

export const memberProfile = (member: SuggestionMember) => {
  const name = normalizeIdentity(member.name);
  const words = multiLetterWords(name);
  const first = Array.head(words);
  const last = Option.filter(Array.last(words), () => words.length >= 2);
  const firstName = Option.flatMap(first, Array.head);
  const lastName = Option.flatMap(last, Array.head);
  const firstInitial = Option.flatMap(first, initialOf);
  const lastInitial = Option.flatMap(last, initialOf);
  const reversed = Array.join(Array.reverse(Array.filterMap(words, Array.head)), "");

  return {
    member,
    words,
    first,
    last,
    fused: Array.filter(
      Array.dedupe([name.fused, reversed]),
      (form) => form.length >= FUSED_MIN_LENGTH,
    ),
    handlePatterns: Array.getSomes([
      Option.map(Option.all([firstInitial, lastName]), Array.join("")),
      Option.map(Option.all([lastName, firstInitial]), Array.join("")),
      Option.map(Option.all([firstName, lastInitial]), Array.join("")),
    ]),
    initials: Option.map(Option.all([firstInitial, lastInitial]), Array.join("")),
    email: pipe(
      Option.fromNullable(member.emailLocalPart),
      Option.map((local) => normalizeEmailLocalPart(local).fused),
      Option.filter((fused) => fused.length >= EMAIL_MIN_LENGTH),
    ),
  } satisfies MemberProfile;
};

export const personProfile = (person: SuggestionPerson) => {
  const names = [normalizeIdentity(person.displayName), normalizeIdentity(person.realName)];
  const handles = [
    ...Array.map(Option.toArray(Option.fromNullable(person.username)), normalizeIdentity),
    ...Array.map(
      Option.toArray(Option.fromNullable(person.emailLocalPart)),
      normalizeEmailLocalPart,
    ),
  ];
  const fields = [...names, ...handles];
  const tokens = Array.dedupe(Array.flatMap(fields, (field) => field.tokens));

  return {
    person,
    tokens,
    tokenSet: HashSet.fromIterable(tokens),
    fused: HashSet.fromIterable([
      ...Array.filter(
        Array.map(fields, (field) => field.fused),
        (fused) => fused.length > 0,
      ),
      ...tokens,
    ]),
    letters: HashSet.fromIterable(Array.filter(tokens, (token) => characters(token).length === 1)),
    handles: HashSet.fromIterable(
      Array.filter(
        Array.map(handles, (handle) => handle.fused),
        (fused) => fused.length > 0,
      ),
    ),
    nameFields: Array.map(names, multiLetterWords),
  } satisfies PersonProfile;
};

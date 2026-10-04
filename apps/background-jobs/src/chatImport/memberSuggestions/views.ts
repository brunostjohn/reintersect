import type {
  MatchRequest,
  NormalizedIdentity,
  SuggestionMember,
} from "#chatImport/memberSuggestions/types";
import { Array, Option, pipe, Record, String } from "effect";
import {
  normalizeEmailLocalPart,
  normalizeIdentity,
} from "#chatImport/memberSuggestions/normalize";
import { providerLabelOf } from "#chatImport/provider";

type ViewEntry = readonly [string, string | string[]];

const present = (value: string | null, normalize: (text: string) => NormalizedIdentity) =>
  pipe(
    Option.fromNullable(value),
    Option.filter((text) => String.isNonEmpty(text.trim())),
    Option.map(normalize),
  );

const identityEntries = (key: string, identity: Option.Option<NormalizedIdentity>) => [
  Option.map(identity, ({ original }): ViewEntry => [key, original]),
  pipe(
    identity,
    Option.filter(
      ({ original, readable }) =>
        String.isNonEmpty(readable) && readable !== original.trim().toLowerCase(),
    ),
    Option.map(({ readable }): ViewEntry => [`${key}ReadsAs`, readable]),
  ),
];

const viewOf = (entries: ReadonlyArray<Option.Option<ViewEntry>>) =>
  Record.fromEntries(Array.getSomes(entries));

export const candidateLabel = (index: number) => `c${index + 1}`;

export const memberView = (member: SuggestionMember) =>
  viewOf([
    ...identityEntries("name", present(member.name, normalizeIdentity)),
    ...identityEntries("emailName", present(member.emailLocalPart, normalizeEmailLocalPart)),
  ]);

export const requestView = ({ provider, member, candidates }: MatchRequest) => ({
  source: providerLabelOf(provider),
  member: memberView(member),
  candidates: Array.map(candidates, ({ person, alsoLooksLike }, index) =>
    viewOf([
      Option.some<ViewEntry>(["id", candidateLabel(index)]),
      ...identityEntries("displayName", present(person.displayName, normalizeIdentity)),
      ...identityEntries(
        provider === "discord" ? "globalName" : "realName",
        present(person.realName, normalizeIdentity),
      ),
      ...identityEntries("username", present(person.username, normalizeIdentity)),
      ...identityEntries("emailName", present(person.emailLocalPart, normalizeEmailLocalPart)),
      Option.map(
        Option.liftPredicate(alsoLooksLike, Array.isNonEmptyReadonlyArray),
        (names): ViewEntry => ["alsoLooksLike", [...names]],
      ),
    ]),
  ),
});

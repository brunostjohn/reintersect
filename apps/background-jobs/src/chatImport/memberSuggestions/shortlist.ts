import type {
  MatchEvidence,
  MatchRequest,
  MemberProfile,
  PersonProfile,
  SuggestionMember,
  SuggestionPerson,
  SuggestMemberMatchesOptions,
} from "#chatImport/memberSuggestions/types";
import { Array, Option, Order, pipe, Record } from "effect";
import {
  CHAT_IMPORT_MATCH_SHORTLIST_FLOOR,
  CHAT_IMPORT_MATCH_SHORTLIST_SIZE,
} from "#chatImport/memberSuggestions/config";
import { evidenceOf, STRENGTH } from "#chatImport/memberSuggestions/evidence";
import { memberProfile, personProfile } from "#chatImport/memberSuggestions/profiles";

const WEIGHT = {
  fullName: 0.8,
  fullNameExact: 0.9,
  fused: 0.9,
  surname: 0.5,
  firstName: 0.4,
  singleName: 0.5,
  firstAndInitial: 0.3,
  handlePattern: 0.7,
  initials: 0.25,
  email: 0.85,
} as const;

interface ScoredPerson {
  readonly person: SuggestionPerson;
  readonly score: number;
}

const BY_SCORE = Order.combine(
  Order.mapInput(Order.reverse(Order.number), (scored: ScoredPerson) => scored.score),
  Order.mapInput(Order.string, (scored: ScoredPerson) => scored.person.personId),
);

const nameWeight = (member: MemberProfile, evidence: MatchEvidence) => {
  const { first, last } = evidence;

  if (first === STRENGTH.exact && last === STRENGTH.exact) return WEIGHT.fullNameExact;
  if (first > 0 && last > 0) return WEIGHT.fullName;
  if (first > 0 && Option.isNone(member.last)) return WEIGHT.singleName * first;
  if (first > 0) return WEIGHT.firstName * first;

  return evidence.surnameOnly ? WEIGHT.surname : 0;
};

const featureWeight = (present: boolean, weight: number) => (present ? weight : 0);

const scorePerson = (member: MemberProfile, person: PersonProfile) => {
  const evidence = evidenceOf(member, person);
  const features = [
    nameWeight(member, evidence),
    featureWeight(evidence.fused, WEIGHT.fused),
    featureWeight(evidence.firstAndInitial, WEIGHT.firstAndInitial),
    featureWeight(evidence.handlePattern, WEIGHT.handlePattern),
    featureWeight(evidence.initials, WEIGHT.initials),
    featureWeight(evidence.emailToken, WEIGHT.email),
  ];

  return 1 - Array.reduce(features, 1, (miss, feature) => miss * (1 - feature));
};

const shortlistFor = (member: MemberProfile, people: ReadonlyArray<PersonProfile>) =>
  pipe(
    people,
    Array.map((person) => ({ person: person.person, score: scorePerson(member, person) })),
    Array.filter((scored) => scored.score >= CHAT_IMPORT_MATCH_SHORTLIST_FLOOR),
    Array.sort(BY_SCORE),
    Array.take(CHAT_IMPORT_MATCH_SHORTLIST_SIZE),
  );

export const buildMatchRequests = ({ provider, members, people }: SuggestMemberMatchesOptions) => {
  const profiles = Array.map(people, personProfile);
  const shortlists = Array.map(members, (member) => ({
    member,
    shortlist: shortlistFor(memberProfile(member), profiles),
  }));
  const membersByPerson = pipe(
    shortlists,
    Array.flatMap(({ member, shortlist }) =>
      Array.map(shortlist, ({ person }) => ({ personId: person.personId, member })),
    ),
    Array.groupBy((entry) => entry.personId),
    Record.map((entries) => Array.map(entries, (entry) => entry.member)),
  );

  return Array.map(
    shortlists,
    ({ member, shortlist }) =>
      ({
        provider,
        member,
        candidates: Array.map(shortlist, ({ person, score }) => ({
          person,
          score,
          alsoLooksLike: pipe(
            Record.get(membersByPerson, person.personId),
            Option.getOrElse(() => Array.empty<SuggestionMember>()),
            Array.filter((other) => other.memberId !== member.memberId),
            Array.map((other) => other.name),
          ),
        })),
      }) satisfies MatchRequest,
  );
};

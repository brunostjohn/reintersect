import type {
  MatchDecision,
  MatchGuard,
  MatchRequest,
  MemberProfile,
  MemberSuggestion,
  NameWords,
  PersonProfile,
} from "#chatImport/memberSuggestions/types";
import { Array, HashMap, Option, pipe } from "effect";
import {
  evidenceOf,
  isCompoundOf,
  isNameLike,
  isStrongEvidence,
  variantsMatch,
} from "#chatImport/memberSuggestions/evidence";
import { memberProfile, personProfile } from "#chatImport/memberSuggestions/profiles";

const FULL_NAME_WORDS = 2;

export interface GuardContext {
  readonly members: ReadonlyArray<MemberProfile>;
  readonly people: HashMap.HashMap<string, PersonProfile>;
  readonly shortlists: HashMap.HashMap<string, ReadonlyArray<string>>;
}

export const guardContext = (requests: ReadonlyArray<MatchRequest>) =>
  ({
    members: Array.map(requests, (request) => memberProfile(request.member)),
    people: HashMap.fromIterable(
      Array.flatMap(requests, (request) =>
        Array.map(
          request.candidates,
          (candidate) => [candidate.person.personId, personProfile(candidate.person)] as const,
        ),
      ),
    ),
    shortlists: HashMap.fromIterable(
      Array.map(
        requests,
        (request) =>
          [
            request.member.memberId,
            Array.map(request.candidates, (candidate) => candidate.person.personId),
          ] as const,
      ),
    ),
  }) satisfies GuardContext;

interface Pair {
  readonly member: MemberProfile;
  readonly person: PersonProfile;
}

const identityHandles = (member: MemberProfile) => [
  ...Option.toArray(Option.filter(member.email, (email) => !isNameLike(member, email))),
  ...member.handlePatterns,
  ...member.fused,
];

const handleHits = ({ member, person }: Pair) =>
  Array.some(
    Array.fromIterable(person.handles),
    (handle) => Array.contains(identityHandles(member), handle) || isCompoundOf(member, handle),
  );

const othersOf = (context: GuardContext, member: MemberProfile) =>
  Array.filter(context.members, (other) => other.member.memberId !== member.member.memberId);

const pointsElsewhere = (context: GuardContext, pair: Pair) =>
  !handleHits(pair) &&
  Array.some(othersOf(context, pair.member), (other) =>
    handleHits({ member: other, person: pair.person }),
  );

const wordMatches = (word: ReadonlyArray<string>, part: Option.Option<ReadonlyArray<string>>) =>
  Option.exists(part, (variants) => variantsMatch(word, variants));

const fieldHas = (field: NameWords, part: Option.Option<ReadonlyArray<string>>) =>
  Array.some(field, (word) => wordMatches(word, part));

const conflictingName = ({ member, person }: Pair) => {
  const supports = (field: NameWords) =>
    fieldHas(field, member.first) && (Option.isNone(member.last) || fieldHas(field, member.last));
  const namesSomeoneElse = (field: NameWords) => {
    if (field.length !== FULL_NAME_WORDS) return false;

    const givenDiffers = Option.exists(
      Array.head(field),
      (given) => !wordMatches(given, member.first),
    );
    const surnameDiffers = Option.exists(
      Option.all([Array.last(field), member.last]),
      ([surname, own]) => !variantsMatch(surname, own),
    );

    return givenDiffers || surnameDiffers;
  };

  return (
    Array.some(person.nameFields, namesSomeoneElse) && !Array.some(person.nameFields, supports)
  );
};

const plausible = (context: GuardContext, pair: Pair) =>
  isStrongEvidence(evidenceOf(pair.member, pair.person)) &&
  !pointsElsewhere(context, pair) &&
  !conflictingName(pair);

export const guardFor = (context: GuardContext, { memberId, personId }: MemberSuggestion) =>
  Option.match(
    Option.all({
      member: Array.findFirst(context.members, (profile) => profile.member.memberId === memberId),
      person: HashMap.get(context.people, personId),
    }),
    {
      onNone: () => Option.some<MatchGuard>("weakEvidence"),
      onSome: ({ member, person }) => {
        const otherCandidates = pipe(
          HashMap.get(context.shortlists, memberId),
          Option.getOrElse(() => Array.empty<string>()),
          Array.filter((candidateId) => candidateId !== personId),
          Array.filterMap((candidateId) => HashMap.get(context.people, candidateId)),
        );
        const checks: ReadonlyArray<readonly [MatchGuard, () => boolean]> = [
          ["weakEvidence", () => !isStrongEvidence(evidenceOf(member, person))],
          ["handlePointsElsewhere", () => pointsElsewhere(context, { member, person })],
          ["conflictingName", () => conflictingName({ member, person })],
          [
            "fitsAnotherMember",
            () =>
              Array.some(othersOf(context, member), (other) =>
                plausible(context, { member: other, person }),
              ),
          ],
          [
            "anotherCandidateFits",
            () =>
              Array.some(
                otherCandidates,
                (other) =>
                  plausible(context, { member, person: other }) &&
                  !Array.some(othersOf(context, member), (rival) =>
                    plausible(context, { member: rival, person: other }),
                  ),
              ),
          ],
        ];

        return Option.map(
          Array.findFirst(checks, ([, tripped]) => tripped()),
          ([guard]) => guard,
        );
      },
    },
  );

export const guardedDecision = (decision: MatchDecision, guard: MatchGuard | null) =>
  guard === null ? decision : { ...decision, personId: null };

import type {
  MatchEvidence,
  MemberProfile,
  PersonProfile,
} from "#chatImport/memberSuggestions/types";
import { Array, HashSet, Option } from "effect";
import { areNicknames } from "#chatImport/memberSuggestions/nicknames";
import { characters, initialOf } from "#chatImport/memberSuggestions/profiles";

const FUZZY_MIN_LENGTH = 5;

const SURNAME_MIN_LENGTH = 3;

export const STRENGTH = { exact: 1, nickname: 0.9, fuzzy: 0.85 } as const;

type Variants = ReadonlyArray<string>;

const tail = (letters: ReadonlyArray<string>, from: number) => Array.join(letters.slice(from), "");

const withinOneEdit = (left: string, right: string) => {
  const leftLetters = characters(left);
  const rightLetters = characters(right);
  const [shorter, longer] =
    leftLetters.length <= rightLetters.length
      ? [leftLetters, rightLetters]
      : [rightLetters, leftLetters];

  if (longer.length - shorter.length > 1) return false;

  return Option.match(
    Array.findFirstIndex(shorter, (letter, index) => letter !== longer[index]),
    {
      onNone: () => true,
      onSome: (index) =>
        shorter.length < longer.length
          ? tail(shorter, index) === tail(longer, index + 1)
          : tail(shorter, index + 1) === tail(longer, index + 1) ||
            (shorter[index] === longer[index + 1] &&
              shorter[index + 1] === longer[index] &&
              tail(shorter, index + 2) === tail(longer, index + 2)),
    },
  );
};

const pairStrength = (left: string, right: string) => {
  if (left === right) return STRENGTH.exact;
  if (areNicknames(left, right)) return STRENGTH.nickname;

  const fuzzy =
    left.length >= FUZZY_MIN_LENGTH &&
    right.length >= FUZZY_MIN_LENGTH &&
    withinOneEdit(left, right);

  return fuzzy ? STRENGTH.fuzzy : 0;
};

const strongest = (variants: Variants, tokens: ReadonlyArray<string>) =>
  Array.reduce(variants, 0, (best, variant) =>
    Array.reduce(tokens, best, (current, token) => Math.max(current, pairStrength(variant, token))),
  );

export const variantsMatch = (left: Variants, right: Variants) => strongest(left, right) > 0;

const wordStrength = (word: Option.Option<Variants>, person: PersonProfile) =>
  Option.match(word, {
    onNone: () => 0,
    onSome: (variants) =>
      Array.some(variants, (variant) => HashSet.has(person.tokenSet, variant))
        ? STRENGTH.exact
        : strongest(variants, person.tokens),
  });

const hasAny = (forms: ReadonlyArray<string>, set: HashSet.HashSet<string>) =>
  Array.some(forms, (form) => HashSet.has(set, form));

const nameParts = (word: Option.Option<Variants>) =>
  Option.getOrElse(word, () => Array.empty<string>());

export const isNameLike = (member: MemberProfile, part: string) =>
  part.length > 0 &&
  Array.some(member.words, (variants) =>
    Array.some(variants, (variant) => variant === part || areNicknames(variant, part)),
  );

const isGivenPart = (member: MemberProfile, part: string) =>
  part.length > 0 &&
  Array.some(nameParts(member.first), (given) => given === part || areNicknames(given, part));

export const isCompoundOf = (member: MemberProfile, token: string) => {
  const initial = Option.flatMap(member.first, initialOf);
  const givenOrInitial = (part: string) =>
    isGivenPart(member, part) || Option.contains(initial, part);
  const withSurname = Array.some(
    Array.filter(nameParts(member.last), (surname) => surname.length >= SURNAME_MIN_LENGTH),
    (surname) =>
      token.length > surname.length &&
      ((token.endsWith(surname) && givenOrInitial(token.slice(0, -surname.length))) ||
        (token.startsWith(surname) && givenOrInitial(token.slice(surname.length)))),
  );
  const withSurnameInitial = Option.exists(
    Option.flatMap(member.last, initialOf),
    (surnameInitial) =>
      token.endsWith(surnameInitial) && isGivenPart(member, token.slice(0, -surnameInitial.length)),
  );

  return withSurname || withSurnameInitial;
};

const emailIdentity = (member: MemberProfile, person: PersonProfile) =>
  Option.exists(member.email, (email) => {
    const onHandle = HashSet.has(person.handles, email);
    const nameLike = isNameLike(member, email);
    const singleWord = Option.isNone(member.last);

    return (
      (onHandle || HashSet.has(person.fused, email)) && (!nameLike || (singleWord && onHandle))
    );
  });

export const evidenceOf = (member: MemberProfile, person: PersonProfile) => {
  const first = wordStrength(member.first, person);
  const last = wordStrength(member.last, person);

  return {
    first,
    last,
    surnameOnly:
      first === 0 &&
      Array.some(
        nameParts(member.last),
        (surname) => surname.length >= SURNAME_MIN_LENGTH && HashSet.has(person.tokenSet, surname),
      ),
    fused: hasAny(member.fused, person.fused),
    fullFused: Option.isSome(member.last) && hasAny(member.fused, person.fused),
    handlePattern: hasAny(member.handlePatterns, person.fused),
    compoundHandle: Array.some(person.tokens, (token) => isCompoundOf(member, token)),
    firstAndInitial:
      first > 0 &&
      Option.exists(Option.flatMap(member.last, initialOf), (initial) =>
        HashSet.has(person.letters, initial),
      ),
    initials: Option.exists(member.initials, (initials) => HashSet.has(person.fused, initials)),
    emailToken: Option.exists(member.email, (email) => HashSet.has(person.fused, email)),
    emailIdentity: emailIdentity(member, person),
  } satisfies MatchEvidence;
};

export const isStrongEvidence = (evidence: MatchEvidence) =>
  (evidence.first > 0 && evidence.last > 0) ||
  evidence.fullFused ||
  evidence.handlePattern ||
  evidence.compoundHandle ||
  evidence.firstAndInitial ||
  evidence.emailIdentity;

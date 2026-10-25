import type { PersonMergeConflictReason } from "./errors";
import type { PersonMergeCandidate } from "./types";
import { Array, Option, Order, pipe, Record } from "effect";
import { emailDomainOf } from "#schema/person";
import { isPublicEmailDomain } from "#workspaceAccess/emailDomains";

export const EMAIL_SUGGESTION_SCORE = 0.9;

export const NAME_SUGGESTION_SCORE = 0.6;

type PersonKind = "member" | "external";

interface MergeSide {
  readonly id: string;
  readonly kind: PersonKind;
  readonly mergedIntoId: string | null;
}

interface MergeSides {
  readonly source: MergeSide;
  readonly target: MergeSide;
  readonly sourceRootId: string;
}

const isMergedElsewhere = ({ source, target, sourceRootId }: MergeSides) =>
  source.mergedIntoId !== null && sourceRootId !== target.id;

export const mergeConflictOf = ({
  source,
  target,
  sourceRootId,
}: MergeSides): Option.Option<PersonMergeConflictReason> => {
  if (target.mergedIntoId !== null) return Option.some("target_merged");
  if (isMergedElsewhere({ source, target, sourceRootId })) return Option.some("source_merged");
  if (source.kind === "member") return Option.some("member_source");

  return Option.none();
};

export const canBeMerged = (left: PersonKind, right: PersonKind) =>
  left === "external" || right === "external";

interface DomainSource {
  readonly domain: string | null;
  readonly email: string | null;
}

export const companyDomainOf = ({ domain, email }: DomainSource) =>
  pipe(
    Option.fromNullable(domain),
    Option.orElse(() => Option.flatMap(Option.fromNullable(email), emailDomainOf)),
    Option.filter((value) => !isPublicEmailDomain(value)),
  );

interface NameCandidate extends DomainSource {
  readonly id: string;
  readonly kind: PersonKind;
  readonly sharedCircle: boolean;
}

interface NameSubject extends DomainSource {
  readonly kind: PersonKind;
}

export const nameSuggestionOf = (
  subject: NameSubject,
  candidate: NameCandidate,
): Option.Option<PersonMergeCandidate> => {
  const sameCompany = Option.getOrElse(
    Option.zipWith(
      companyDomainOf(subject),
      companyDomainOf(candidate),
      (mine, theirs) => mine === theirs,
    ),
    () => false,
  );

  return Option.liftPredicate(
    candidate.sharedCircle && sameCompany
      ? { personId: candidate.id, reason: "email" as const, score: EMAIL_SUGGESTION_SCORE }
      : { personId: candidate.id, reason: "name" as const, score: NAME_SUGGESTION_SCORE },
    () => canBeMerged(subject.kind, candidate.kind),
  );
};

const byScore = Order.mapInput(Order.number, (candidate: PersonMergeCandidate) => candidate.score);

export const strongestPerPerson = (candidates: ReadonlyArray<PersonMergeCandidate>) =>
  pipe(
    candidates,
    Array.groupBy(({ personId }) => personId),
    Record.values,
    Array.map((group) => Array.max(group, byScore)),
    Array.sort(
      Order.mapInput(Order.string, (candidate: PersonMergeCandidate) => candidate.personId),
    ),
  );

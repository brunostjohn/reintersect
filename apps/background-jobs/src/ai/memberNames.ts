import type { MemberNameCandidate } from "#ai/types";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Option, Order, pipe } from "effect";
import { formatDisplayName } from "#ai/tools/lib";

export const loadActiveMemberNames = Effect.fn("ai.memberNames.loadActive")(function* ({
  organizationId,
}: {
  readonly organizationId: string;
}) {
  const db = yield* PrismaService;

  const rows = yield* db.member.findMany({
    where: { organizationId, deactivated: false },
    orderBy: { id: "asc" },
    select: { id: true, user: { select: { name: true, firstName: true, lastName: true } } },
  });

  return Array.filterMap(rows, ({ id, user }) =>
    pipe(
      Option.fromNullable(formatDisplayName(user)),
      Option.map((displayName) => ({ memberId: id, displayName })),
    ),
  );
});

const firstToken = (name: string) => name.trim().split(/\s+/u)[0] ?? "";

const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");

const namePattern = (name: string) =>
  Array.map(name.trim().split(/\s+/u), escapeRegExp).join("\\s+").replace(/['’]/gu, "['’]");

const sameName = (left: string, right: string) =>
  new RegExp(`^${namePattern(left)}$`, "iu").test(right.trim());

const NAME_BOUNDARY_CHARACTER = "[\\p{L}\\p{M}\\p{N}\\p{Pc}\\-\\u2010\\u2011'’]";

const nameAlternation = (candidates: ReadonlyArray<MemberNameCandidate>) => {
  const names = Array.flatMap(candidates, ({ displayName }) => {
    const fullName = displayName.trim();
    const firstName = firstToken(fullName);

    return [fullName, firstName];
  });
  const alternatives = pipe(
    names,
    Array.filter((name) => name.length > 0),
    Array.dedupeWith(sameName),
    Array.sort(Order.reverse(Order.mapInput(Order.number, (name: string) => name.length))),
    Array.map(namePattern),
  );

  return alternatives.length > 0
    ? new RegExp(
        `(?<!${NAME_BOUNDARY_CHARACTER})(${alternatives.join("|")})(?:['’]s?)?(?!${NAME_BOUNDARY_CHARACTER})`,
        "giu",
      )
    : null;
};

export const resolveUniqueMemberName = (
  name: string,
  candidates: ReadonlyArray<MemberNameCandidate>,
) => {
  if (name.trim().length === 0) return null;

  const exact = Array.filter(candidates, (candidate) => sameName(name, candidate.displayName));
  const matches =
    exact.length > 0
      ? exact
      : Array.filter(candidates, (candidate) => sameName(name, firstToken(candidate.displayName)));

  return matches.length === 1 ? (matches[0]?.memberId ?? null) : null;
};

export const matchMemberNamesInText = (
  texts: ReadonlyArray<string>,
  candidates: ReadonlyArray<MemberNameCandidate>,
) => {
  const pattern = nameAlternation(candidates);
  if (pattern === null) return { members: [], ambiguousNames: [], memberNameMatches: [] };

  const matchedNames = Array.flatMap(texts, (text) =>
    Array.map(Array.fromIterable(text.matchAll(pattern)), (match) => match[1] ?? match[0]),
  );
  const matches = Array.map(matchedNames, (name) => ({
    name,
    memberId: resolveUniqueMemberName(name, candidates),
  }));
  const memberIds = pipe(
    matches,
    Array.filterMap(({ memberId }) => Option.fromNullable(memberId)),
    Array.dedupe,
  );
  const memberNameMatches = pipe(
    matches,
    Array.filterMap(({ name, memberId }) =>
      memberId === null ? Option.none() : Option.some({ name, memberId }),
    ),
    Array.dedupeWith(
      (left, right) => sameName(left.name, right.name) && left.memberId === right.memberId,
    ),
  );
  const ambiguousNames = pipe(
    matches,
    Array.filter(({ memberId }) => memberId === null),
    Array.map(({ name }) => name),
    Array.dedupeWith(sameName),
  );
  const members = Array.filterMap(memberIds, (memberId) =>
    Array.findFirst(candidates, (candidate) => candidate.memberId === memberId),
  );

  return { members, ambiguousNames, memberNameMatches };
};

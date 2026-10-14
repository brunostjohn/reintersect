import { Array, Match, Option, Schema } from "effect";

export interface MemoryScopeMember {
  readonly kind: "member";
  readonly organizationId: string;
  readonly memberId: string;
}

export interface MemoryScopeCircle {
  readonly kind: "circle";
  readonly organizationId: string;
  readonly teamId: string;
}

export interface MemoryScopeWorkspace {
  readonly kind: "workspace";
  readonly organizationId: string;
}

export interface MemoryScopeRepository {
  readonly kind: "repository";
  readonly organizationId: string;
  readonly repositoryId: string;
  readonly repositoryFullName: string | null;
}

export interface MemoryScopePair {
  readonly kind: "pair";
  readonly organizationId: string;
  readonly memberAId: string;
  readonly memberBId: string;
}

export type MemoryScope =
  | MemoryScopeMember
  | MemoryScopeCircle
  | MemoryScopeWorkspace
  | MemoryScopeRepository
  | MemoryScopePair;

export type MemoryScopeKind = MemoryScope["kind"];

export const MemoryScopeKindSchema = Schema.Literal(
  "member",
  "circle",
  "workspace",
  "repository",
  "pair",
);

export interface MemorySubject {
  readonly memberId: string;
  readonly orgId: string;
  readonly userId: string;
}

const SCOPE_KEY_SEPARATOR = ":";

export const scopeKey = Match.type<MemoryScope>().pipe(
  Match.discriminatorsExhaustive("kind")({
    member: (scope) => `member${SCOPE_KEY_SEPARATOR}${scope.memberId}`,
    circle: (scope) => `circle${SCOPE_KEY_SEPARATOR}${scope.teamId}`,
    workspace: (scope) => `workspace${SCOPE_KEY_SEPARATOR}${scope.organizationId}`,
    repository: (scope) => `repository${SCOPE_KEY_SEPARATOR}${scope.repositoryId}`,
    pair: (scope) =>
      `pair${SCOPE_KEY_SEPARATOR}${scope.memberAId}${SCOPE_KEY_SEPARATOR}${scope.memberBId}`,
  }),
);

export interface PairMemoryScopeOptions {
  readonly organizationId: string;
  readonly memberIds: readonly [string, string];
}

export const pairMemoryScope = ({
  organizationId,
  memberIds: [left, right],
}: PairMemoryScopeOptions): MemoryScopePair =>
  left < right
    ? { kind: "pair", organizationId, memberAId: left, memberBId: right }
    : { kind: "pair", organizationId, memberAId: right, memberBId: left };

export const pairScopesOf = (scopes: ReadonlyArray<MemoryScope>) =>
  Array.filter(scopes, (scope): scope is MemoryScopePair => scope.kind === "pair");

export const dedupeScopes = <S extends MemoryScope>(scopes: ReadonlyArray<S>) =>
  Array.dedupeWith(scopes, (left, right) => scopeKey(left) === scopeKey(right));

const splitScopeKey = (key: string) => {
  const [kind, ...rest] = key.split(SCOPE_KEY_SEPARATOR);

  return { kind, value: rest.join(SCOPE_KEY_SEPARATOR) };
};

export const parseScopeKey = ({
  organizationId,
  scopeKey: key,
}: {
  readonly organizationId: string;
  readonly scopeKey: string;
}) => {
  const { kind, value } = splitScopeKey(key);

  if (value.length === 0) return Option.none<MemoryScope>();

  return Match.value(kind).pipe(
    Match.when("member", () =>
      Option.some<MemoryScope>({ kind: "member", organizationId, memberId: value }),
    ),
    Match.when("circle", () =>
      Option.some<MemoryScope>({ kind: "circle", organizationId, teamId: value }),
    ),
    Match.when("workspace", () =>
      value === organizationId
        ? Option.some<MemoryScope>({ kind: "workspace", organizationId })
        : Option.none<MemoryScope>(),
    ),
    Match.when("repository", () =>
      Option.some<MemoryScope>({
        kind: "repository",
        organizationId,
        repositoryId: value,
        repositoryFullName: null,
      }),
    ),
    Match.when("pair", () => {
      const [memberAId, memberBId, ...extra] = value.split(SCOPE_KEY_SEPARATOR);

      return memberAId !== undefined &&
        memberBId !== undefined &&
        extra.length === 0 &&
        memberAId !== "" &&
        memberAId < memberBId
        ? Option.some<MemoryScope>({ kind: "pair", organizationId, memberAId, memberBId })
        : Option.none<MemoryScope>();
    }),
    Match.orElse(() => Option.none<MemoryScope>()),
  );
};

import type { MemoryScope, MemoryScopeCircle } from "@reintersect/agent-memory";
import { dedupeScopes, pairMemoryScope, scopeKey } from "@reintersect/agent-memory";
import { Array, Effect, Match, Option } from "effect";
import { Audience, ChatReaders, type PairAudience, ToolAudience } from "#ai/tools/audience";

export type MemorySourceVisibility = "include" | "omit";

export type CircleScopeRefusal =
  | "personalInCircle"
  | "repositoryInCircle"
  | "circleOutsideCircle"
  | "personalInPair"
  | "repositoryInPair"
  | "circleOutsidePair";

export interface PairAudienceMemoryScopeOptions {
  readonly organizationId: string;
  readonly pair: Pick<PairAudience, "memberIds">;
}

export const pairAudienceMemoryScope = ({ organizationId, pair }: PairAudienceMemoryScopeOptions) =>
  pairMemoryScope({ organizationId, memberIds: pair.memberIds });

const pairAllowsScope = (pair: PairAudience, scope: MemoryScope) =>
  Match.value(scope).pipe(
    Match.discriminatorsExhaustive("kind")({
      workspace: () => true,
      circle: ({ teamId }) => Array.contains(pair.allowedCircleIds, teamId),
      pair: (candidate) =>
        scopeKey(candidate) ===
        scopeKey(pairAudienceMemoryScope({ organizationId: candidate.organizationId, pair })),
      member: () => false,
      repository: () => false,
    }),
  );

const publicMemoryScopesOf = Audience.$match({
  Caller: (): ReadonlyArray<MemoryScopeCircle> => [],
  Circle: ({ publicMemoryScopes }): ReadonlyArray<MemoryScopeCircle> => publicMemoryScopes ?? [],
  Pair: (): ReadonlyArray<MemoryScopeCircle> => [],
});

const allowsScope = (audience: Audience, scope: MemoryScope) =>
  Audience.$match(audience, {
    Caller: () => true,
    Circle: ({ circleId }) =>
      scope.kind === "workspace" ||
      (scope.kind === "circle" && scope.teamId === circleId) ||
      Array.some(
        publicMemoryScopesOf(audience),
        (readable) => scopeKey(readable) === scopeKey(scope),
      ),
    Pair: (pair) => pairAllowsScope(pair, scope),
  });

const sourceVisibility = Audience.$match({
  Caller: (): MemorySourceVisibility => "include",
  Circle: (): MemorySourceVisibility => "omit",
  Pair: (): MemorySourceVisibility => "omit",
});

export const memoryAudience = Effect.map(
  Effect.all([ToolAudience, ChatReaders]),
  ([audience, readers]) => {
    const allows = (scope: MemoryScope) => allowsScope(audience, scope);
    const publicScopes = publicMemoryScopesOf(audience);

    return {
      allows,
      readable: (granted: ReadonlyArray<MemoryScope>) =>
        dedupeScopes([...Array.filter(granted, allows), ...publicScopes]),
      publicCircle: (circleId: string | undefined) =>
        Array.findFirst(publicScopes, ({ teamId }) => teamId === circleId),
      sources: Option.match(readers, {
        onNone: () => sourceVisibility(audience),
        onSome: (): MemorySourceVisibility => "omit",
      }),
    };
  },
);

export interface CircleScopeRefusalOptions {
  readonly audience: Audience;
  readonly circleId: string | undefined;
  readonly scope: string;
}

export const circleScopeRefusal = ({ audience, circleId, scope }: CircleScopeRefusalOptions) =>
  Audience.$match(audience, {
    Caller: () => Option.none<CircleScopeRefusal>(),
    Circle: (circle) =>
      Match.value(scope).pipe(
        Match.when("personal", () => Option.some<CircleScopeRefusal>("personalInCircle")),
        Match.when("repository", () => Option.some<CircleScopeRefusal>("repositoryInCircle")),
        Match.orElse(() =>
          circleId === undefined || circleId === circle.circleId
            ? Option.none<CircleScopeRefusal>()
            : Option.some<CircleScopeRefusal>("circleOutsideCircle"),
        ),
      ),
    Pair: (pair) =>
      Match.value(scope).pipe(
        Match.when("personal", () => Option.some<CircleScopeRefusal>("personalInPair")),
        Match.when("repository", () => Option.some<CircleScopeRefusal>("repositoryInPair")),
        Match.orElse(() =>
          circleId === undefined || Array.contains(pair.allowedCircleIds, circleId)
            ? Option.none<CircleScopeRefusal>()
            : Option.some<CircleScopeRefusal>("circleOutsidePair"),
        ),
      ),
  });

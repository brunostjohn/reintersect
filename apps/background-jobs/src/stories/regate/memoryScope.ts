import type { MemoryScopeRow, ScopesWithinOptions } from "./types.ts";
import {
  circleStoryGate,
  memberStoryGate,
  pairStoryGate,
  StoryAudience,
  type StoryGate,
} from "@reintersect/effect/schema";
import { Array, Effect, HashSet, Match, Option } from "effect";
import { coversGate } from "#stories/access/covers";

export const MEMORY_SCOPE_SELECT = {
  scopeKind: true,
  teamId: true,
  memberId: true,
  pairMemberAId: true,
  pairMemberBId: true,
} as const;

const gatedAudience = (gate: StoryGate) => StoryAudience.Gated({ gate });

const scopeAudienceOf = (scope: MemoryScopeRow) =>
  Match.value(scope.scopeKind).pipe(
    Match.withReturnType<Option.Option<StoryAudience>>(),
    Match.when("workspace", () => Option.some(StoryAudience.Workspace())),
    Match.when("circle", () =>
      Option.map(Option.fromNullable(scope.teamId), (teamId) =>
        gatedAudience(circleStoryGate(teamId)),
      ),
    ),
    Match.when("member", () =>
      Option.map(Option.fromNullable(scope.memberId), (memberId) =>
        gatedAudience(memberStoryGate(memberId)),
      ),
    ),
    Match.when("pair", () =>
      Option.map(
        Option.all([
          Option.fromNullable(scope.pairMemberAId),
          Option.fromNullable(scope.pairMemberBId),
        ]),
        ([memberAId, memberBId]) => gatedAudience(pairStoryGate(memberAId, memberBId)),
      ),
    ),
    Match.orElse(() => Option.none()),
  );

export const scopeKeyOf = ({
  scopeKind,
  teamId,
  memberId,
  pairMemberAId,
  pairMemberBId,
}: MemoryScopeRow) =>
  Array.join(
    Array.map([scopeKind, teamId, memberId, pairMemberAId, pairMemberBId], (part) => part ?? ""),
    "\u0000",
  );

export const scopesWithin = Effect.fn("stories.regate.scopesWithin")(function* ({
  organizationId,
  scopes,
  target,
}: ScopesWithinOptions) {
  const distinct = Array.dedupeWith(
    scopes,
    (left, right) => scopeKeyOf(left) === scopeKeyOf(right),
  );

  const within = yield* Effect.filter(distinct, (scope) =>
    Option.match(scopeAudienceOf(scope), {
      onNone: () => Effect.succeed(false),
      onSome: (audience) => coversGate({ organizationId, audience, gate: Option.some(target) }),
    }),
  );

  return HashSet.fromIterable(Array.map(within, scopeKeyOf));
});

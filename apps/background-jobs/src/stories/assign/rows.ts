import type { CascadeUnit, StandingFacts } from "./types.ts";
import { StoryAudience, StoryGateSchema } from "@reintersect/effect/schema";
import { Array, Effect, Match, Option, Schema } from "effect";
import { STORY_UNIT_WORKSPACE_ROOM } from "#stories/units/types";

export const whenAny = <A, E, R>(
  keys: ReadonlyArray<unknown>,
  query: Effect.Effect<ReadonlyArray<A>, E, R>,
) =>
  Effect.if(Array.isNonEmptyReadonlyArray(keys), {
    onTrue: () => query,
    onFalse: () => Effect.succeed(Array.empty<A>()),
  });

export const heldUnderUnitGate = (gateKey: string, unit: CascadeUnit) =>
  Option.match(unit.gate, { onNone: () => true, onSome: (gate) => gateKey === gate });

export const roomGateOf = (roomKey: string) =>
  Effect.transposeMapOption(
    Option.liftPredicate(roomKey, (key) => key !== STORY_UNIT_WORKSPACE_ROOM),
    (key) => Schema.decodeUnknown(StoryGateSchema)(key),
  ).pipe(Effect.orDie);

export const unitRoomKey = (unit: CascadeUnit) =>
  Option.getOrElse(unit.gate, () => STORY_UNIT_WORKSPACE_ROOM);

export const audienceRoomKey = (audience: StoryAudience) =>
  StoryAudience.$match(audience, {
    Workspace: () => STORY_UNIT_WORKSPACE_ROOM,
    Gated: ({ gate }) => gate,
  });

export const storyStanding = (story: StandingFacts) =>
  Match.value(story).pipe(
    Match.when(
      ({ mergedIntoStoryId }) => mergedIntoStoryId !== null,
      () => "merged" as const,
    ),
    Match.when(
      ({ archivedAt }) => archivedAt !== null,
      () => "archived" as const,
    ),
    Match.when(
      ({ dismissedAt }) => dismissedAt !== null,
      () => "dismissed" as const,
    ),
    Match.orElse(() => "live" as const),
  );

export const centroidOf = (profile: { readonly centroid: ReadonlyArray<number> } | null) =>
  Option.flatMap(Option.fromNullable(profile), ({ centroid }) =>
    Option.liftPredicate(centroid, Array.isNonEmptyReadonlyArray),
  );

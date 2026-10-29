import type { StoryHumanEditSession } from "@reintersect/story-doc";
import { Array, Match, Option } from "effect";

export const exactEditor = ({ attribution, memberIds }: StoryHumanEditSession) =>
  Option.liftPredicate(Array.headNonEmpty(memberIds), () => attribution === "exact");

export const analyticsRegion = ({ region }: StoryHumanEditSession) =>
  Match.value(region).pipe(
    Match.when("title", () => "title" as const),
    Match.when("now", () => "now" as const),
    Match.when("history", () => "history" as const),
    Match.orElse(() => "body" as const),
  );

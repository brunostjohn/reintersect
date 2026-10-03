import type { CircleDraftChannel, CirclePlacement } from "./types";
import { disprovenBotFeed, provenBotFeed, provenInactive } from "@reintersect/zero/mutations";
import { Option, pipe } from "effect";

export type SuggestionKind = "inactive" | "feed";

export interface SuggestionWindow {
  readonly nowMs: number;
  readonly windowDays: number;
}

export const suggestionKind = (channel: CircleDraftChannel, window: SuggestionWindow) =>
  pipe(
    Option.liftPredicate(channel, (candidate) => !candidate.isGeneral),
    Option.flatMap((candidate) =>
      provenInactive(candidate, window)
        ? Option.some<SuggestionKind>("inactive")
        : Option.liftPredicate<SuggestionKind>("feed", () => provenBotFeed(candidate)),
    ),
  );

export const leftOutPeopleChannel = (channel: CircleDraftChannel, proposed: CirclePlacement) =>
  proposed.kind === "skipped" && proposed.reason === "botFeed" && disprovenBotFeed(channel);

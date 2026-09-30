import type { RecapCardImages, RecapCardParticipant, RecapCardSource } from "./types";
import { recapSummaryCounts } from "@reintersect/recap-svelte/sections";
import { Array, Option, String } from "effect";
import { MARK_DOTS } from "$lib/markDots";
import { formatCallLength, sharedRecapTitle } from "$lib/recapFacts";
import { cardFace, cardWorkspace, FACT_SEPARATOR, markDots } from "./facesCard";

const CARD_DATE = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});

export const recapCardPeople = (participants: readonly RecapCardParticipant[]) =>
  Array.take(
    Array.filter(participants, (person) => person.joined && person.kind !== "agent"),
    MARK_DOTS.length,
  );

export const recapCard = (recap: RecapCardSource, images: RecapCardImages) => {
  const { call, summary, participants } = recap;

  const facts = Array.getSomes([
    Option.map(Option.fromNullable(call.startedAt), (startedAt) => CARD_DATE.format(startedAt)),
    Option.map(Option.fromNullable(call.durationSeconds), formatCallLength),
    Array.head(recapSummaryCounts(summary, 1)),
  ]);

  return {
    title: sharedRecapTitle(recap),
    headline: Option.getOrNull(Option.liftPredicate(summary.headline.trim(), String.isNonEmpty)),
    workspace: cardWorkspace({ name: call.workspaceName, logo: images.logo }),
    workspaceName: call.workspaceName,
    facts: facts.length === 0 ? null : Array.join(facts, FACT_SEPARATOR),
    dots: markDots(Array.map(recapCardPeople(participants), cardFace(images.photos))),
  };
};

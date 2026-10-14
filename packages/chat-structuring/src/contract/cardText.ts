import type { CandidateCard } from "./candidates.ts";
import type { ConversationCard, StatusSet } from "./card.ts";
import type { People } from "./primitives.ts";
import { Array, Option, pipe } from "effect";
import { modelText } from "./modelText.ts";

const MINUTE_MS = 60_000;

const HOUR_MS = 60 * MINUTE_MS;

const DAY_MS = 24 * HOUR_MS;

const plural = (count: number, unit: string) => `${count} ${unit}${count === 1 ? "" : "s"} ago`;

export const relativeAge = (fromMs: number, toMs: number) => {
  const elapsed = Math.max(0, toMs - fromMs);

  if (elapsed < MINUTE_MS) return "just now";
  if (elapsed < HOUR_MS) return plural(Math.floor(elapsed / MINUTE_MS), "minute");
  if (elapsed < 2 * DAY_MS) return plural(Math.floor(elapsed / HOUR_MS), "hour");

  return plural(Math.floor(elapsed / DAY_MS), "day");
};

export const lastActiveText = (card: Pick<ConversationCard, "lastActivityAt">, at: string) =>
  `last active ${relativeAge(Date.parse(card.lastActivityAt), Date.parse(at))}`;

const sourceText = (card: ConversationCard | CandidateCard) => {
  if (!("candidateSource" in card)) return Option.none<string>();
  if (card.retrievalRank === undefined) return Option.some(`source: ${card.candidateSource}`);

  return Option.some(`source: ${card.candidateSource} #${card.retrievalRank + 1}`);
};

const listLine = (label: string, items: ReadonlyArray<string>) =>
  pipe(
    Option.liftPredicate(items, Array.isNonEmptyReadonlyArray),
    Option.map((values) => `${label}: ${Array.join(values, ", ")}`),
  );

export const displayName = (people: People, personId: string) =>
  Option.getOrElse(Option.fromNullable(people[personId]), () => personId);

export const statusLabel = (statuses: Option.Option<StatusSet>, statusId: string) =>
  pipe(
    statuses,
    Option.flatMap(({ statuses: entries }) =>
      Array.findFirst(entries, ({ id }) => id === statusId),
    ),
    Option.match({ onNone: () => statusId, onSome: ({ label }) => label }),
  );

export interface CardTextOptions {
  readonly card: ConversationCard | CandidateCard;
  readonly label: string;
  readonly at: string;
  readonly people?: People;
  readonly statuses?: StatusSet;
}

export const cardText = ({ card, label, at, people = {}, statuses }: CardTextOptions) => {
  const name = (personId: string) => displayName(people, personId);

  return pipe(
    [
      Option.some(`[${label}] ${card.title}`),
      Option.some(
        Array.join(
          [
            `status: ${statusLabel(Option.fromNullable(statuses), card.status)}`,
            lastActiveText(card, at),
            ...Option.toArray(sourceText(card)),
          ],
          " · ",
        ),
      ),
      Option.liftPredicate(`line: ${card.line}`, () => card.line !== ""),
      listLine(
        "participants",
        Array.map(card.participants, ({ id, messageCount }) => `${name(id)} (${messageCount})`),
      ),
      listLine("waiting on", Array.map(card.waitingOn, name)),
      listLine(
        "open questions",
        Array.map(
          card.openQuestions,
          ({ askedBy, addressedTo }) =>
            `${name(askedBy)} → ${Array.join(Array.map(addressedTo, name), " ")}`,
        ),
      ),
      listLine("references", card.references),
      Option.liftPredicate("recent:", () => card.lastMessages.length > 0),
    ],
    Array.getSomes,
    (lines) => [
      ...lines,
      ...Array.map(
        card.lastMessages,
        (message) => `- ${name(message.authorId)}: ${modelText(message)}`,
      ),
    ],
    Array.join("\n"),
  );
};

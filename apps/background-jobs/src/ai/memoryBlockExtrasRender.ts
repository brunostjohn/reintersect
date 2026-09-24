import type {
  MemoryContradiction,
  MemoryWorkStateFact,
  PersonMemoryFact,
  PersonMemoryFacts,
} from "@reintersect/agent-memory";
import type { MemoryBlockExtras } from "#ai/memoryBlockExtras";
import { redactSecrets } from "@reintersect/effect/utils";
import { Array, Option } from "effect";
import { promptContextValue, promptMemoryText } from "#ai/prompts/index";
import { MEMORY_DATE_FORMAT, scopeLabel, section } from "./memoryBlockRender";

const FACT_INDENT = "  ";

const safeText = (value: string, sensitiveValues: ReadonlyArray<string>) =>
  promptMemoryText(redactSecrets(value, sensitiveValues));

const contradictionLine = (
  contradiction: MemoryContradiction,
  sensitiveValues: ReadonlyArray<string>,
) =>
  `- Earlier you said "${safeText(contradiction.previous.text, sensitiveValues)}" (${MEMORY_DATE_FORMAT.format(contradiction.previous.createdAt)}), now "${safeText(contradiction.latest.text, sensitiveValues)}"; going with the newer one (ids ${contradiction.previous.id}, ${contradiction.latest.id})`;

const lastTimeLine = (fact: MemoryWorkStateFact, sensitiveValues: ReadonlyArray<string>) =>
  `- ${safeText(fact.text, sensitiveValues)} (work state, ${MEMORY_DATE_FORMAT.format(fact.createdAt)}, id ${fact.id})`;

interface PersonFactLineOptions {
  readonly circleLabels: ReadonlyMap<string, string>;
  readonly fact: PersonMemoryFact;
  readonly sensitiveValues: ReadonlyArray<string>;
}

const personFactLine = ({ circleLabels, fact, sensitiveValues }: PersonFactLineOptions) =>
  `${FACT_INDENT}- ${safeText(fact.text, sensitiveValues)} (${fact.kind}, ${scopeLabel(circleLabels)(fact.scope)}, ${MEMORY_DATE_FORMAT.format(fact.createdAt)}, id ${fact.id})`;

interface PersonLinesOptions {
  readonly circleLabels: ReadonlyMap<string, string>;
  readonly person: PersonMemoryFacts;
  readonly sensitiveValues: ReadonlyArray<string>;
}

const personLines = ({ circleLabels, person, sensitiveValues }: PersonLinesOptions) => [
  `- ${promptContextValue(redactSecrets(person.name, sensitiveValues))}`,
  ...Array.map(person.facts, (fact) => personFactLine({ circleLabels, fact, sensitiveValues })),
];

export interface MemoryExtrasSectionsOptions {
  readonly circleLabels: ReadonlyMap<string, string>;
  readonly extras: MemoryBlockExtras;
  readonly sensitiveValues: ReadonlyArray<string>;
}

export const memoryExtrasSections = ({
  circleLabels,
  extras,
  sensitiveValues,
}: MemoryExtrasSectionsOptions) =>
  Array.getSomes([
    section(
      "contradiction",
      Option.toArray(
        Option.map(extras.contradiction, (contradiction) =>
          contradictionLine(contradiction, sensitiveValues),
        ),
      ),
    ),
    section(
      "last time",
      Option.toArray(Option.map(extras.lastTime, (fact) => lastTimeLine(fact, sensitiveValues))),
    ),
    section(
      "people here",
      Array.flatMap(extras.people, (person) =>
        personLines({ circleLabels, person, sensitiveValues }),
      ),
    ),
  ]);

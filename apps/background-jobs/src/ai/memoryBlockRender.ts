import type {
  EntityAliasName,
  MemoryRelation,
  MemoryScope,
  RetrievedMemory,
} from "@reintersect/agent-memory";
import type { MemorySourceVisibility } from "#ai/tools/memoryAudience";
import {
  redactSecrets,
  SYSTEM_METADATA_CLOSE_TAG,
  SYSTEM_METADATA_OPEN_TAG,
} from "@reintersect/effect/utils";
import { Array, Match, Option, pipe } from "effect";
import {
  MEMORY_RELATION_CHAR_CAP,
  MEMORY_TURN_NAME_LIMIT,
  MEMORY_TURN_RELATION_LIMIT,
  promptContextValue,
  promptMemoryText,
  promptUntrustedMemoryText,
} from "#ai/prompts/index";

const UNNAMED_APP_SOURCE = "an app";

export const MEMORY_DATE_FORMAT = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

const circleName = (circleLabels: ReadonlyMap<string, string>, teamId: string) =>
  pipe(
    Option.fromNullable(circleLabels.get(teamId)),
    Option.map(promptContextValue),
    Option.getOrElse(() => teamId),
  );

export const scopeLabel = (circleLabels: ReadonlyMap<string, string>) =>
  Match.type<MemoryScope>().pipe(
    Match.discriminatorsExhaustive("kind")({
      member: () => "personal",
      circle: (scope) => `Circle: ${circleName(circleLabels, scope.teamId)}`,
      workspace: () => "workspace",
      repository: (scope) => `Repository: ${scope.repositoryFullName ?? scope.repositoryId}`,
      pair: () => "this direct conversation",
    }),
  );

const sourceLabel = (fact: RetrievedMemory, sensitiveValues: ReadonlyArray<string>) =>
  pipe(
    Array.head(fact.sources),
    Option.map(({ kind, label, permalink }) => {
      const safe = promptMemoryText(redactSecrets(label, sensitiveValues));
      const link = permalink === null ? "" : ` ${permalink}`;

      return Match.value(kind).pipe(
        Match.whenOr("connector", "app", (tool) => `, learned from ${safe}${link} (${tool})`),
        Match.orElse(() => `, learned in "${safe}"${link}`),
      );
    }),
    Option.getOrElse(() => ""),
  );

export interface MemoryFactTextOptions {
  readonly sensitiveValues: ReadonlyArray<string>;
  readonly sources: MemorySourceVisibility;
}

export const memoryFactText = (
  fact: RetrievedMemory,
  { sensitiveValues, sources }: MemoryFactTextOptions,
) => {
  const text = redactSecrets(fact.text, sensitiveValues);

  return Option.match(
    Array.findFirst(fact.sources, ({ kind }) => kind === "app"),
    {
      onNone: () => promptMemoryText(text),
      onSome: ({ label }) =>
        promptUntrustedMemoryText({
          source:
            sources === "include" ? redactSecrets(label, sensitiveValues) : UNNAMED_APP_SOURCE,
          text,
        }),
    },
  );
};

const relationLine = (relation: MemoryRelation, sensitiveValues: ReadonlyArray<string>) =>
  `- ${promptMemoryText(
    redactSecrets(
      `${relation.subject} ${relation.relation.replaceAll("_", " ")} ${relation.object}`,
      sensitiveValues,
    ).slice(0, MEMORY_RELATION_CHAR_CAP),
  )}`;

const nameLine = (name: EntityAliasName, sensitiveValues: ReadonlyArray<string>) =>
  `- ${promptMemoryText(redactSecrets(`${name.alias}: ${name.canonicalName}`, sensitiveValues))}`;

interface MemoryFactLineOptions {
  readonly circleLabels: ReadonlyMap<string, string>;
  readonly sensitiveValues: ReadonlyArray<string>;
  readonly sources?: MemorySourceVisibility;
}

export const memoryFactLine = (
  fact: RetrievedMemory,
  { circleLabels, sensitiveValues, sources = "include" }: MemoryFactLineOptions,
) => {
  const learned = sources === "include" ? sourceLabel(fact, sensitiveValues) : "";

  return `- ${memoryFactText(fact, { sensitiveValues, sources })} (${fact.kind}, ${scopeLabel(circleLabels)(fact.scope)}, ${MEMORY_DATE_FORMAT.format(fact.createdAt)}${learned}, id ${fact.id})`;
};

export interface MemoryMetadataBlockOptions {
  readonly circleLabels: ReadonlyMap<string, string>;
  readonly extras?: ReadonlyArray<string>;
  readonly facts: ReadonlyArray<RetrievedMemory>;
  readonly names?: ReadonlyArray<EntityAliasName>;
  readonly relations?: ReadonlyArray<MemoryRelation>;
  readonly sensitiveValues: ReadonlyArray<string>;
  readonly sources?: MemorySourceVisibility;
}

export const section = (heading: string, lines: ReadonlyArray<string>) =>
  lines.length === 0
    ? Option.none<string>()
    : Option.some(`${heading}:\n${Array.join(lines, "\n")}`);

export const memoryMetadataBlock = ({
  circleLabels,
  extras,
  facts,
  names,
  relations,
  sensitiveValues,
  sources,
}: MemoryMetadataBlockOptions) => {
  const lines = facts.map((fact) =>
    memoryFactLine(fact, { circleLabels, sensitiveValues, sources }),
  );
  const nameLines = pipe(
    names ?? Array.empty<EntityAliasName>(),
    Array.take(MEMORY_TURN_NAME_LIMIT),
    Array.map((name) => nameLine(name, sensitiveValues)),
  );
  const relationLines = pipe(
    relations ?? Array.empty<MemoryRelation>(),
    Array.take(MEMORY_TURN_RELATION_LIMIT),
    Array.map((relation) => relationLine(relation, sensitiveValues)),
  );
  const sections = [
    ...Array.getSomes([
      section("memory", lines),
      section("names", nameLines),
      section("relations", relationLines),
    ]),
    ...(extras ?? Array.empty<string>()),
  ];

  return sections.length === 0
    ? Option.none<string>()
    : Option.some(
        `${SYSTEM_METADATA_OPEN_TAG}\n${Array.join(sections, "\n")}\n${SYSTEM_METADATA_CLOSE_TAG}`,
      );
};

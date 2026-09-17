import type { MemoryScope, RetrievedMemory, ScopeProfile } from "@reintersect/agent-memory";
import { memoryFactLine, promptProfileText } from "@reintersect/background-jobs/ai/tools";
import { redactSecrets } from "@reintersect/effect/utils";
import { Array, Match, pipe } from "effect";

export const RECALL_CONTEXT_CHAR_CAP = 4000;

const OPEN_TAG = "<reintersect_memory>";
const CLOSE_TAG = "</reintersect_memory>";
const GUIDANCE =
  "Use this as if you already knew it; never say it was retrieved. Facts record what was true when written.";
const FACTS_HEADING = "Facts:";
const PREFERENCES_HEADING = "Your preferences:";
const FRAME_CHARS = [OPEN_TAG, GUIDANCE, CLOSE_TAG].join("\n").length;

const RECALL_FACT_OPTIONS = {
  circleLabels: new Map<string, string>(),
  sensitiveValues: Array.empty<string>(),
};

const profileHeading = Match.type<MemoryScope>().pipe(
  Match.discriminatorsExhaustive("kind")({
    member: () => "About you",
    circle: () => "Circle",
    workspace: () => "Workspace",
    repository: (scope) => `Repository ${scope.repositoryFullName ?? scope.repositoryId}`,
  }),
);

const profileLine = (profile: ScopeProfile) =>
  `${profileHeading(profile.scope)}: ${promptProfileText(redactSecrets(profile.summary))}`;

const section = (heading: string, lines: ReadonlyArray<string>) =>
  Array.isEmptyReadonlyArray(lines) ? Array.empty<string>() : [heading, ...lines];

const withinBudget = (lines: ReadonlyArray<string>, budget: number) =>
  pipe(
    Array.scan(lines, 0, (used, line) => used + line.length + 1),
    Array.drop(1),
    Array.zip(lines),
    Array.takeWhile(([used]) => used <= budget),
    Array.map(([, line]) => line),
  );

export const renderRecallBlock = ({
  facts,
  profiles,
}: {
  readonly facts: ReadonlyArray<RetrievedMemory>;
  readonly profiles: ReadonlyArray<ScopeProfile>;
}) => {
  const profileLines = pipe(
    profiles,
    Array.filter(({ summary }) => summary.trim().length > 0),
    Array.map(profileLine),
  );
  const [shared, personal] = Array.partition(facts, (fact) => fact.scope.kind === "member");
  const body = [
    ...profileLines,
    ...section(
      FACTS_HEADING,
      shared.map((fact) => memoryFactLine(fact, RECALL_FACT_OPTIONS)),
    ),
    ...section(
      PREFERENCES_HEADING,
      personal.map((fact) => memoryFactLine(fact, RECALL_FACT_OPTIONS)),
    ),
  ];

  if (Array.isEmptyReadonlyArray(body)) return "";

  return [
    OPEN_TAG,
    GUIDANCE,
    ...withinBudget(body, RECALL_CONTEXT_CHAR_CAP - FRAME_CHARS),
    CLOSE_TAG,
  ].join("\n");
};

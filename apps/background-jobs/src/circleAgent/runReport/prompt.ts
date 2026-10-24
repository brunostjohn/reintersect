import type { CircleAgentRunReport, RunChange } from "./types";
import { Array, Match, Option } from "effect";
import { promptContextValue } from "#ai/prompts/index";
import { fence, SECTION_SEPARATOR } from "#circleAgent/promptMaterial";
import { CIRCLE_AGENT_MATERIAL_TAGS } from "#circleAgent/promptSections";

const outcomeLine = ({ outcome, outcomeSentence }: CircleAgentRunReport) => {
  const ended = Match.value(outcome).pipe(
    Match.when("complete", () => "It finished and said its task is done."),
    Match.when("failed", () => "It failed and didn't finish its task."),
    Match.when("waiting", () => "It stopped to wait on a person before it can go on."),
    Match.when("undeclared", () => "It stopped without saying whether its task is done."),
    Match.exhaustive,
  );

  return Option.match(outcomeSentence, {
    onNone: () => `Outcome: ${ended}`,
    onSome: (sentence) => `Outcome: ${ended} In its words: ${promptContextValue(sentence)}`,
  });
};

const changeKind = (change: RunChange) =>
  Match.value(change.kind).pipe(
    Match.when("pull_request", () => "Pull request"),
    Match.when("issue", () => "Issue"),
    Match.when("reference", () => "Link"),
    Match.exhaustive,
  );

const changeLine = (change: RunChange) =>
  `- ${changeKind(change)}: [${promptContextValue(change.title)}](${change.url})${Option.match(
    change.state,
    { onNone: () => "", onSome: (state) => ` (${promptContextValue(state)})` },
  )}`;

const listSection = (heading: string, lines: ReadonlyArray<string>, empty: string) =>
  `${heading}:\n${Array.match(lines, { onEmpty: () => empty, onNonEmpty: (present) => present.join("\n") })}`;

export const runMaterialBody = (run: CircleAgentRunReport) =>
  [
    `Task: ${promptContextValue(run.task)}`,
    `Run link: ${run.link}`,
    `Started by: ${run.starter.name}`,
    ...Option.toArray(Option.map(run.brief, (brief) => `Brief:\n${brief}`)),
    outcomeLine(run),
    listSection(
      "What it's waiting on",
      Array.map(run.waitingOn, (wait) => `- ${promptContextValue(wait)}`),
      "Nothing.",
    ),
    listSection(
      "What it changed, from its records",
      Array.map(run.changes, changeLine),
      "No pull requests on record. Its final message may still name what it did.",
    ),
    listSection(
      "What it looked at or linked, not changes it made",
      Array.map(run.referenced, changeLine),
      "Nothing.",
    ),
    Option.match(run.finalMessage, {
      onNone: () => "Final message: none.",
      onSome: (message) => `Final message:\n${message}`,
    }),
  ].join(SECTION_SEPARATOR);

export const runMaterialSection = (run: CircleAgentRunReport) =>
  `## The run you're reporting on\n\n${fence(CIRCLE_AGENT_MATERIAL_TAGS.run, runMaterialBody(run))}`;
